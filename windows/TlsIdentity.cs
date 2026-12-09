using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace Ryadom {
 // TLS identity of the host and TOFU pinning of the host certificate on clients.
 internal static class TlsIdentity {
  private static readonly SslProtocols Protocols=(SslProtocols)3072; // TLS 1.2 (enum value is missing in .NET 4.0 reference assemblies)
  public static string PinFile { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Ryadom","tls-pins.txt"); } }
  public sealed class PinMismatchException : IOException {
   public string PinKey {get;private set;}
   public PinMismatchException(string pinKey,string message):base(message){PinKey=pinKey;}
  }
  public static string FormatFingerprint(string fingerprint) {
   if(string.IsNullOrEmpty(fingerprint))return "";
   var text=new StringBuilder(fingerprint.Length+fingerprint.Length/4);
   for(int i=0;i<fingerprint.Length;i++){if(i>0&&i%4==0)text.Append(' ');text.Append(char.ToUpperInvariant(fingerprint[i]));}
   return text.ToString();
  }
  public static string Fingerprint(X509Certificate2 certificate) {
   if(certificate==null)return "";
   using(var sha=SHA256.Create()){byte[] hash=sha.ComputeHash(certificate.RawData);var text=new StringBuilder(hash.Length*2);foreach(byte b in hash)text.Append(b.ToString("x2"));return text.ToString();}
  }
  public static X509Certificate2 EnsureHostCertificate(string dataDir,out string fingerprint) {
   string dir=Path.Combine(dataDir,"tls");Directory.CreateDirectory(dir);
   string pfx=Path.Combine(dir,"host.pfx"),passwordFile=Path.Combine(dir,"password.txt"),fingerprintFile=Path.Combine(dir,"fingerprint.txt");
   if(!File.Exists(pfx)||!File.Exists(passwordFile))Generate(dir,pfx,passwordFile);
   string password=File.ReadAllText(passwordFile).Trim();
   var certificate=new X509Certificate2(pfx,password,X509KeyStorageFlags.Exportable|X509KeyStorageFlags.PersistKeySet);
   fingerprint=Fingerprint(certificate);
   try{File.WriteAllText(fingerprintFile,fingerprint,new UTF8Encoding(false));}catch{}
   return certificate;
  }
  private static string Quote(string value){return "'"+value.Replace("'","''")+"'";}
  private static void Generate(string dir,string pfx,string passwordFile) {
   string script=
    "$ErrorActionPreference='Stop';"+
    "$dir="+Quote(dir)+";"+
    "$pfx="+Quote(pfx)+";"+
    "$passwordFile="+Quote(passwordFile)+";"+
    "if(-not (Test-Path -LiteralPath $passwordFile)){$b=New-Object byte[] 32;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);[IO.File]::WriteAllText($passwordFile,[Convert]::ToBase64String($b))}"+
    "$pwd=(Get-Content -LiteralPath $passwordFile -Raw).Trim();$secure=ConvertTo-SecureString $pwd -AsPlainText -Force;"+
    "$cert=New-SelfSignedCertificate -Type SSLServerAuthentication -Subject 'CN=Ryadom Host' -DnsName 'ryadom.local','localhost' -KeyAlgorithm RSA -KeyLength 2048 -CertStoreLocation 'Cert:\\CurrentUser\\My' -NotAfter (Get-Date).AddYears(5) -KeyExportPolicy Exportable;"+
    "Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $secure | Out-Null;"+
    "Remove-Item -LiteralPath ('Cert:\\CurrentUser\\My\\'+$cert.Thumbprint) -Force;";
   var start=new ProcessStartInfo("powershell.exe","-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand "+Convert.ToBase64String(Encoding.Unicode.GetBytes(script))){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
   using(var process=Process.Start(start)) {
    string output=process.StandardOutput.ReadToEnd()+process.StandardError.ReadToEnd();
    if(!process.WaitForExit(60000)){try{process.Kill();}catch{}throw new IOException("Не удалось создать TLS-сертификат: превышено время ожидания.");}
    if(process.ExitCode!=0||!File.Exists(pfx))throw new IOException("Не удалось создать TLS-сертификат. "+output.Trim());
   }
  }
  // TOFU: the first seen fingerprint is pinned; a changed certificate is rejected with a clear message.
  private static readonly object PinLock=new object();
  public static bool Validate(string pinKey,X509Certificate2 certificate,string pinFile,out string error) {
   error="";
   string fingerprint=Fingerprint(certificate);
   lock(PinLock) {
    string existing;
    if(!TryReadPin(pinKey,pinFile,out existing,out error))return false;
    if(string.IsNullOrEmpty(existing)) {
     if(!TryWritePin(pinKey,fingerprint,pinFile,out error))return false;
     return true;
    }
    if(string.Equals(existing,fingerprint,StringComparison.OrdinalIgnoreCase))return true;
    error="Сертификат главного устройства изменился. Сбросьте доверие для этого адреса и подключитесь заново, если главное устройство переустанавливали.";
    return false;
   }
  }
  public static bool HasPin(string pinKey,string pinFile,out string fingerprint,out string error) {
   lock(PinLock) { return TryReadPin(pinKey,pinFile,out fingerprint,out error)&&!string.IsNullOrEmpty(fingerprint); }
  }
  public static bool Remember(string pinKey,string fingerprint,string pinFile,out string error) {
   lock(PinLock) { return TryWritePin(pinKey,fingerprint,pinFile,out error); }
  }
  public static bool Forget(string pinKey,string pinFile,out string error) {
   error="";
   lock(PinLock) {
    try {
     if(!File.Exists(pinFile))return true;
     string encoded=Convert.ToBase64String(Encoding.UTF8.GetBytes(pinKey));
     var lines=File.ReadAllLines(pinFile).Where(x=>{string[] p=x.Split('\t');return p.Length!=2||p[0]!=encoded;}).ToList();
     string tmp=pinFile+".tmp-"+Guid.NewGuid().ToString("N");
     File.WriteAllLines(tmp,lines,new UTF8Encoding(false));
     try{if(File.Exists(pinFile))File.Replace(tmp,pinFile,null);else File.Move(tmp,pinFile);}catch{try{File.Delete(tmp);}catch{}throw;}
     return true;
    }catch(Exception e){error="Не удалось сбросить доверие в "+pinFile+": "+e.Message;return false;}
   }
  }
  private static bool TryReadPin(string key,string file,out string pin,out string error) {
   pin=null;error="";
   try {
    if(!File.Exists(file))return true;
    string encoded=Convert.ToBase64String(Encoding.UTF8.GetBytes(key));
    foreach(string line in File.ReadAllLines(file)){string[] parts=line.Split('\t');if(parts.Length==2&&parts[0]==encoded){pin=parts[1];return true;}}
    return true;
   }catch(Exception e){error="Не удалось прочитать хранилище сертификатов "+file+": "+e.Message;return false;}
  }
  private static bool TryWritePin(string key,string fingerprint,string file,out string error) {
   error="";
   try {
    string encoded=Convert.ToBase64String(Encoding.UTF8.GetBytes(key));
    var lines=File.Exists(file)?File.ReadAllLines(file).Where(x=>{string[] p=x.Split('\t');return p.Length!=2||p[0]!=encoded;}).ToList():new List<string>();
    lines.Add(encoded+"\t"+fingerprint);
    string dir=Path.GetDirectoryName(file);Directory.CreateDirectory(dir);
    string tmp=file+".tmp-"+Guid.NewGuid().ToString("N");
    File.WriteAllLines(tmp,lines,new UTF8Encoding(false));
    try {
     if(File.Exists(file))File.Replace(tmp,file,null);
     else File.Move(tmp,file);
    }catch{try{File.Delete(tmp);}catch{}throw;}
    return true;
   }catch(Exception e){error="Не удалось сохранить отпечаток в "+file+": "+e.Message;return false;}
  }
  // Probe used before joining: performs a TLS handshake and reads /api/health over TLS.
  // It never pins a certificate on first use: the caller must show the fingerprint and call Remember().
  public static string Probe(LanInterface nic,string host,int port){string fingerprint;bool firstUse;return Probe(nic,host,port,out fingerprint,out firstUse);}
  public static string Probe(LanInterface nic,string host,int port,out string fingerprint,out bool firstUse){return Probe(nic,host,port,out fingerprint,out firstUse,PinFile);}
  public static string Probe(LanInterface nic,string host,int port,out string fingerprint,out bool firstUse,string pinFile) {
   fingerprint="";firstUse=false;
   using(var client=LanInterfaces.Connect(nic,host,port)) {
    client.ReceiveTimeout=15000;client.SendTimeout=15000;
    string pinKey=host+":"+port,seen="",failure="";bool mismatch=false,firstSeen=false;
    using(var ssl=new SslStream(client.GetStream(),false,(sender,certificate,chain,errors)=>{
     if(certificate==null)return false;
     var cert2=new X509Certificate2(certificate);
     seen=Fingerprint(cert2);
     string known;
     if(!TryReadPin(pinKey,pinFile,out known,out failure))return false;
     if(string.IsNullOrEmpty(known)){firstSeen=true;return true;}
     if(string.Equals(known,seen,StringComparison.OrdinalIgnoreCase)){firstSeen=false;return true;}
     failure="Сертификат главного устройства изменился. Сбросьте доверие для этого адреса и подключитесь заново, если главное устройство переустанавливали.";
     mismatch=true;return false;
    })) {
     try{ssl.AuthenticateAsClient(host,null,Protocols,false);}
     catch(AuthenticationException){
      if(mismatch)throw new PinMismatchException(pinKey,failure);
      throw new IOException(failure??"Главное устройство не поддерживает защищённое соединение. Обновите приложение BesideBox на главном устройстве.");
     }
     byte[] request=Encoding.ASCII.GetBytes("GET /api/health HTTP/1.1\r\nHost: "+host+":"+port+"\r\nConnection: close\r\n\r\n");
     ssl.Write(request,0,request.Length);ssl.Flush();
     var buffer=new byte[2048];int total=0,read;
     while(total<buffer.Length&&(read=ssl.Read(buffer,total,buffer.Length-total))>0)total+=read;
     string text=Encoding.UTF8.GetString(buffer,0,total);
     if(!text.StartsWith("HTTP/1.1 200")&&!text.StartsWith("HTTP/1.0 200"))throw new IOException("Главное устройство не ответило по защищённому каналу.");
     if(!text.Contains("\"app\":\"ryadom\""))throw new IOException("По адресу отвечает не BesideBox.");
     fingerprint=seen;
     firstUse=firstSeen;
     return text;
    }
   }
  }
 }
}
