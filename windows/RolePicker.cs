using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Ryadom {
 internal sealed class RolePicker : Form {
  public bool Hosting;public string Target="";public int TargetPort=4280;public string TargetHostId="",TargetFingerprint="";public LanInterface Network;
  public List<LanInterface> Networks;
  private readonly TextBox address=new TextBox();private readonly ListBox chats=new ListBox();private readonly Label status=new Label();private readonly Button search=new Button();
  private readonly string previousHostId,previousFingerprint;private FoundChat selected;private readonly Button updates=new Button();private bool checkingUpdates,manualAfterCheck;private UpdateInfo availableUpdate;
  public RolePicker(string previous) : this(previous,"",""){}
  private static readonly Color Bg=Color.FromArgb(244,244,246),Surface=Color.FromArgb(255,255,255),Ink=Color.FromArgb(23,23,27),Muted=Color.FromArgb(97,99,109),Line=Color.FromArgb(222,222,228),Accent=Color.FromArgb(74,91,208),AccentDark=Color.FromArgb(53,70,184),Warning=Color.FromArgb(138,90,70);
  public RolePicker(string previous,string previousHostId,string previousFingerprint) {
   this.previousHostId=previousHostId??"";this.previousFingerprint=previousFingerprint??"";
   Text="BesideBox "+UpdateChecker.CurrentVersion.ToString(3)+" · выбор главного устройства";ClientSize=new Size(560,620);MinimumSize=new Size(576,660);StartPosition=FormStartPosition.CenterScreen;BackColor=Bg;ForeColor=Ink;Font=new Font("Segoe UI",10);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;AutoScaleMode=AutoScaleMode.Dpi;
   var logoPanel=new Panel{Bounds=new Rectangle(40,30,44,44),BackColor=Accent};Controls.Add(logoPanel);
   logoPanel.Controls.Add(new Label{Text="B",Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,ForeColor=Surface,Font=new Font("Segoe UI Semibold",19),BackColor=Color.Transparent});
   Controls.Add(new Label{Text="BESIDEBOX · ЛОКАЛЬНЫЙ ЧАТ",Bounds=new Rectangle(102,28,300,18),Font=new Font("Segoe UI",8.5f,FontStyle.Bold),ForeColor=Muted,AutoSize=false});
   var title=new Label{Text="Кто сегодня главный?",Font=new Font("Segoe UI Semibold",22),ForeColor=Ink,Bounds=new Rectangle(100,46,440,40),AutoSize=false};Controls.Add(title);
   Controls.Add(new Label{Text="Создайте чат на этом устройстве или выберите уже запущенный.\nПровод и Wi-Fi подходят: нужен один домашний роутер.",Bounds=new Rectangle(40,112,480,48),ForeColor=Muted,Font=new Font("Segoe UI",10)});
   var create=new Button{Text="Создать чат на этом компьютере",Bounds=new Rectangle(40,170,480,46),BackColor=Accent,ForeColor=Surface,FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI Semibold",10.5f),Cursor=Cursors.Hand};create.FlatAppearance.BorderSize=0;create.FlatAppearance.MouseOverBackColor=AccentDark;create.FlatAppearance.MouseDownBackColor=AccentDark;Controls.Add(create);
   create.Click+=(s,e)=>{try{Networks=LanInterfaces.Read();Hosting=true;DialogResult=DialogResult.OK;}catch(Exception ex){status.Text="Не удалось определить сетевой адаптер: "+ex.Message;}};
   Controls.Add(new Panel{Bounds=new Rectangle(40,238,480,1),BackColor=Line});
   Controls.Add(new Label{Text="ИЛИ ПОДКЛЮЧИТЬСЯ",Bounds=new Rectangle(40,250,310,22),Font=new Font("Segoe UI",8.5f,FontStyle.Bold),ForeColor=Muted});
   search.Text="Найти в сети";search.Bounds=new Rectangle(390,243,130,32);search.BackColor=Surface;search.ForeColor=Accent;search.FlatStyle=FlatStyle.Flat;search.FlatAppearance.BorderColor=Line;search.FlatAppearance.BorderSize=1;search.Cursor=Cursors.Hand;Controls.Add(search);search.Click+=async(s,e)=>await Search();
   chats.Bounds=new Rectangle(40,282,480,96);chats.BorderStyle=BorderStyle.FixedSingle;chats.BackColor=Surface;chats.ForeColor=Ink;chats.Font=new Font("Segoe UI",9.5f);chats.IntegralHeight=false;Controls.Add(chats);chats.SelectedIndexChanged+=(s,e)=>{selected=chats.SelectedItem as FoundChat;if(selected!=null){address.Text=selected.Address+":"+selected.Port;TargetHostId=selected.HostId;TargetFingerprint=selected.TlsFingerprint;}};
   address.Bounds=new Rectangle(40,394,310,36);address.Text=previous;address.BorderStyle=BorderStyle.FixedSingle;address.BackColor=Surface;address.ForeColor=Ink;address.Font=new Font("Segoe UI",10);Controls.Add(address);var join=new Button{Text="Подключиться",Bounds=new Rectangle(360,394,160,36),BackColor=Surface,ForeColor=Accent,FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI Semibold",9.5f),Cursor=Cursors.Hand};join.FlatAppearance.BorderColor=Line;join.FlatAppearance.BorderSize=1;join.FlatAppearance.MouseOverBackColor=Color.FromArgb(237,239,252);Controls.Add(join);join.Click+=(s,e)=>Join();address.TextChanged+=(s,e)=>{if(selected!=null&&address.Text!=selected.Address+":"+selected.Port){selected=null;TargetHostId="";TargetFingerprint="";}};
   status.Bounds=new Rectangle(40,442,480,58);status.ForeColor=Warning;status.Font=new Font("Segoe UI",9);status.AutoEllipsis=true;Controls.Add(status);
   if(LanInterfaces.IsLocal(HostOf(previous))){address.Text="";status.Text="Сохранённый адрес относится к этому компьютеру. Выберите другое главное устройство.";}
   Controls.Add(new Label{Text="История принадлежит текущему чату.\nПри завершении главного она очищается у всех устройств.\nBesideBox может оставаться включённым.",Bounds=new Rectangle(40,512,480,68),ForeColor=Muted,Font=new Font("Segoe UI",8.7f)});
   Controls.Add(new Label{Text="Локальная сеть · без облака · BesideBox "+UpdateChecker.CurrentVersion.ToString(3),Bounds=new Rectangle(40,592,300,18),ForeColor=Muted,Font=new Font("Segoe UI",8.5f)});
   updates.Text="Проверить обновления";updates.Bounds=new Rectangle(350,584,170,30);updates.BackColor=Surface;updates.ForeColor=Accent;updates.FlatStyle=FlatStyle.Flat;updates.FlatAppearance.BorderColor=Line;updates.FlatAppearance.BorderSize=1;updates.Font=new Font("Segoe UI",8.5f);updates.Cursor=Cursors.Hand;Controls.Add(updates);updates.Click+=async(s,e)=>{if(availableUpdate!=null){UpdateChecker.Prompt(this,true,availableUpdate);return;}await CheckUpdates(true);};
   Shown+=async(s,e)=>{var find=Search();var check=CheckUpdates(false);await Task.WhenAll(find,check);};AcceptButton=join;
  }  private static string HostOf(string value){if(string.IsNullOrWhiteSpace(value))return "";string text=value.Trim();int colon=text.LastIndexOf(':');return colon>0?text.Substring(0,colon):text;}
  internal static RolePicker Restore() {
   try {
    string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Ryadom");
    string roleFile=Path.Combine(data,"desktop-role"),targetFile=Path.Combine(data,"last-target"),hostFile=Path.Combine(data,"last-host");
    if(!File.Exists(roleFile))return null;
    bool hosting=File.ReadAllText(roleFile).Trim()=="host";
    string target=File.Exists(targetFile)?File.ReadAllText(targetFile).Trim():"";
    string hostId="",fingerprint="";
    if(File.Exists(hostFile))foreach(string line in File.ReadAllLines(hostFile)){int at=line.IndexOf('=');if(at<0)continue;string key=line.Substring(0,at),value=line.Substring(at+1);if(key=="id")hostId=value;else if(key=="fingerprint")fingerprint=value;}
    if(!hosting&&string.IsNullOrEmpty(target))return null;
    var picker=new RolePicker(target,hostId,fingerprint);
    picker.Hosting=hosting;
    picker.Networks=LanInterfaces.Read();
    if(!hosting){
     int colon=target.LastIndexOf(':');if(colon<1||colon==target.Length-1)return null;
     picker.Target=target.Substring(0,colon);int port;if(!int.TryParse(target.Substring(colon+1),out port)||port<1||port>65535)return null;picker.TargetPort=port;
     picker.Network=picker.Networks.FirstOrDefault(n=>n.Contains(picker.Target));
     if(picker.Network==null)return null;
    }
    return picker;
   }catch{return null;}
  }
  private async Task CheckUpdates(bool manual){
   if(checkingUpdates){if(manual){manualAfterCheck=true;updates.Text="Проверяем…";}return;}
   checkingUpdates=true;var before=updates.Text;if(manual)updates.Text="Проверяем…";
   try{
    UpdateInfo info=null;
    if(manual&&availableUpdate!=null)info=availableUpdate;
    else info=await Task.Run(()=>{UpdateInfo foundInfo;return UpdateChecker.TryFind(out foundInfo)?foundInfo:null;});
    if(IsDisposed)return;
    availableUpdate=info;
    if(info!=null){updates.Text="Доступно "+info.Version;updates.Tag=info;}
    else{updates.Text="Проверить обновления";updates.Tag=null;}
    if(manual){
     if(info!=null)UpdateChecker.Prompt(this,true,info);
     else MessageBox.Show(this,"Установлена последняя версия BesideBox.","Обновления",MessageBoxButtons.OK,MessageBoxIcon.Information);
    }
   }catch{if(manual)MessageBox.Show(this,"Не удалось проверить обновления. Проверьте подключение к интернету.","Обновления",MessageBoxButtons.OK,MessageBoxIcon.Warning);updates.Text=before;}
   finally{checkingUpdates=false;updates.Enabled=true;}
   if(manualAfterCheck){manualAfterCheck=false;await CheckUpdates(true);}
  }  private async Task Search(){search.Enabled=false;status.Text="Ищем чаты через Wi-Fi и Ethernet…";try{var found=await Task.Run(()=>{Networks=LanInterfaces.Read();return LanDiscovery.Find(Networks);});if(IsDisposed)return;var visible=found.Where(item=>!LanInterfaces.IsLocal(item.Address)).ToList();chats.Items.Clear();foreach(var item in visible)chats.Items.Add(item);var remembered=!string.IsNullOrEmpty(previousHostId)?visible.FirstOrDefault(item=>item.HostId==previousHostId):null;if(remembered!=null){chats.SelectedItem=remembered;status.Text="Сохранённое главное найдено по идентичности. Проверьте адрес и подключитесь.";}else status.Text=visible.Count>0?"Выберите устройство или введите его адрес вручную.":found.Count>0?"Найден только этот компьютер. Он уже главный — выберите другое устройство или создайте чат здесь.":"Чаты не найдены. Создайте чат на другом устройстве или введите его адрес. Проверьте изоляцию клиентов / гостевую сеть роутера.";}catch(Exception e){if(!IsDisposed)status.Text=e.Message;}finally{if(!IsDisposed)search.Enabled=true;}}
  private void Join(){
   try{
    Uri uri;string input=address.Text.Trim();if(input.StartsWith("https://",StringComparison.OrdinalIgnoreCase))input="http://"+input.Substring(8);else if(!input.StartsWith("http://",StringComparison.OrdinalIgnoreCase))input="http://"+input;
    if(!Uri.TryCreate(input,UriKind.Absolute,out uri)||uri.Scheme!="http"||uri.UserInfo!=""||uri.Query!=""||uri.Fragment!=""||uri.AbsolutePath!="/"||!LanInterfaces.Private(uri.Host))throw new Exception("Введите локальный адрес, например 192.168.1.38:4280.");
    if(LanInterfaces.IsLocal(uri.Host))throw new Exception("Этот компьютер уже является главным устройством. Нельзя подключиться к самому себе: выберите другое устройство или оставьте текущую роль.");
    Networks=LanInterfaces.Read();Network=Networks.FirstOrDefault(n=>n.Contains(uri.Host));if(Network==null)throw new Exception("Адрес не относится к вашей проводной или Wi-Fi подсети. Используйте домашний адрес, не адрес Happ.");
    int port=uri.IsDefaultPort?4280:uri.Port;string fingerprint;bool firstUse;
    try{TlsIdentity.Probe(Network,uri.Host,port,out fingerprint,out firstUse);}
    catch(TlsIdentity.PinMismatchException mismatch){
     var reset=MessageBox.Show(this,mismatch.Message+"\n\nСбросить доверие для "+mismatch.PinKey+"? После этого подключитесь снова и проверьте новый отпечаток.","Сертификат главного изменился",MessageBoxButtons.YesNo,MessageBoxIcon.Warning);
     if(reset==DialogResult.Yes){string error;if(!TlsIdentity.Forget(mismatch.PinKey,TlsIdentity.PinFile,out error))throw new Exception(error);status.Text="Доверие сброшено. Подключитесь снова и проверьте отпечаток сертификата.";}
     return;
    }
    catch(Exception tls){throw new Exception("Нет защищённого соединения с главным устройством: "+tls.Message+". Проверьте входящие TCP 4280 / UDP 42800 на главном, профиль сети «Частная» и правила стороннего брандмауэра.");}
    if(selected!=null&&!string.IsNullOrEmpty(selected.TlsFingerprint)&&!string.Equals(selected.TlsFingerprint,fingerprint,StringComparison.OrdinalIgnoreCase))throw new Exception("Отпечаток найденного главного не совпал с сертификатом. Возможно, адрес занял другой компьютер. Обновите поиск и проверьте отпечаток.");
    if(firstUse){
     string confirm="Впервые подключаетесь к "+uri.Host+":"+port+".\n\nОтпечаток сертификата:\n"+TlsIdentity.FormatFingerprint(fingerprint)+"\n\nСверьте отпечаток на главном устройстве: Настройки → Безопасность. Доверять этому устройству?";
     if(MessageBox.Show(this,confirm,"Проверка сертификата",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){status.Text="Подключение отменено: сертификат не подтверждён.";return;}
     string error;if(!TlsIdentity.Remember(uri.Host+":"+port,fingerprint,TlsIdentity.PinFile,out error))throw new Exception("Не удалось сохранить доверие: "+error);
    }
    Target=uri.Host;TargetPort=port;Hosting=false;TargetFingerprint=fingerprint;if(selected!=null)TargetHostId=selected.HostId;DialogResult=DialogResult.OK;
   }catch(Exception e){status.Text=e.Message;}
  }
 }
}
