using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class ZhiKe : Form {
    const string Local = "http://127.0.0.1:5178";
    const string Pan = "https://pan.sjtu.edu.cn";
    const string Canvas = "https://oc.sjtu.edu.cn";
    static readonly HttpClient client = new HttpClient(new HttpClientHandler {
        UseProxy = false, AllowAutoRedirect = false
    }) {Timeout = TimeSpan.FromMinutes(3)};
    static CoreWebView2Environment engine;
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly Panel bar = new Panel { Dock=DockStyle.Top, Height=48, BackColor=Color.White };
    readonly Label status = new Label { AutoEllipsis=true, Left=174,Top=12,Height=27 };
    readonly Button send = new Button { Text="使用此文件", Width=124, Top=8, Height=32,Visible=false };
    readonly bool home;
    string folder, staged;
    bool closing;
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args) {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        bool first;
        using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset,"Local\\ZhiKe.Show",out first)) {
            if(!first){signal.Set();return;}
            var window=new ZhiKe(true);
            window.Shown+=async (s,e)=>{
                try {
                    string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ZhiKe","WebView");
                    engine=await CoreWebView2Environment.CreateAsync(null,profile);
                    await window.Init();
                    window.view.Source=new Uri(Local+"/?desktop=1"+(Array.IndexOf(args,"--updates")>=0?"#updates":""));
                } catch(Exception ex) {MessageBox.Show("无法启动知课，请检查 Microsoft Edge WebView2 Runtime。\n"+ex.Message);window.Close();}
            };
            var timer=new System.Windows.Forms.Timer{Interval=350};
            timer.Tick+=(s,e)=>{
                if(signal.WaitOne(0)){
                    if(window.WindowState==FormWindowState.Minimized)window.WindowState=FormWindowState.Normal;
                    window.Activate();
                    if(window.view.CoreWebView2!=null)window.view.CoreWebView2.ExecuteScriptAsync("if(typeof show==='function')show(1)");
                }
            };
            timer.Start();
            Application.Run(window);
        }
    }

    ZhiKe(bool main) {
        home=main; Text="知课 · Canvas 助手";
        StartPosition=FormStartPosition.CenterScreen;
        Font=new Font("Microsoft YaHei UI",10);
        MinimumSize=new Size(780,560);
        Size=new Size(Math.Min(1420,Screen.PrimaryScreen.WorkingArea.Width-36),Math.Min(960,Screen.PrimaryScreen.WorkingArea.Height-36));
        Controls.Add(view);
        if(!home){
            Controls.Add(bar);
            var back=new Button{Text="← 返回",Left=12,Top=8,Height=32,Width=78};
            back.Click+=(s,e)=>{if(view.CanGoBack)view.GoBack();else Close();};
            var refresh=new Button{Text="刷新",Left=96,Top=8,Height=32,Width=66};
            refresh.Click+=(s,e)=>view.Reload();
            bar.Controls.AddRange(new Control[]{back,refresh,status,send});
            bar.Resize+=(s,e)=>{send.Left=bar.Width-140;status.Width=Math.Max(40,bar.Width-325);};
            send.Click+=async (s,e)=>await Arm();
            status.MouseDown+=(s,e)=>{
                if(staged!=null && OnPan() && e.Button==MouseButtons.Left){
                    var data=new DataObject();data.SetData(DataFormats.FileDrop,new string[]{staged});
                    status.DoDragDrop(data,DragDropEffects.Copy);
                }
            };
        }
        FormClosed+=(s,e)=>Cleanup();
    }

    protected override async void OnFormClosing(FormClosingEventArgs e) {
        if(home && !closing && e.CloseReason==CloseReason.UserClosing){
            e.Cancel=true;closing=true;
            Hide();
            try{await Task.WhenAny(Post("windowClosed","{}"),Task.Delay(3000));}catch{}
            Close();return;
        }
        base.OnFormClosing(e);
    }
    static Task<HttpResponseMessage> Post(string action,string body) {
        var req=new HttpRequestMessage(HttpMethod.Post,Local+"/api/"+action);
        req.Headers.Add("X-Canvas","local");
        req.Content=new StringContent(body,Encoding.UTF8,"application/json");
        return client.SendAsync(req,HttpCompletionOption.ResponseHeadersRead);
    }
    async Task Init() {
        await view.EnsureCoreWebView2Async(engine);
        var core=view.CoreWebView2;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsStatusBarEnabled=false;
        core.NavigationStarting+=(s,e)=>{
            Uri url;
            if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out url)){e.Cancel=true;return;}
            if(home && url.GetLeftPart(UriPartial.Authority)==Local && url.AbsolutePath.StartsWith("/native/")){
                e.Cancel=true;
                if(view.Source!=null && view.Source.GetLeftPart(UriPartial.Authority)==Local)
                    BeginInvoke((Action)(()=>OpenCampus(url.AbsolutePath)));
                return;
            }
            if(home && url.GetLeftPart(UriPartial.Authority)!=Local){
                e.Cancel=true;if(url.Scheme=="https")BeginInvoke((Action)(()=>Child(url.AbsoluteUri,"链接",null)));
            } else if(!home && url.Scheme!="https" && url.Scheme!="about" && url.Scheme!="blob")e.Cancel=true;
        };
        core.NewWindowRequested+=async (s,e)=>{
            e.Handled=true;
            if(!e.Uri.StartsWith("https://") && e.Uri!="about:blank")return;
            var defer=e.GetDeferral();
            try{
                var other=new ZhiKe(false);other.Show(this);await other.Init();
                e.NewWindow=other.view.CoreWebView2;
            } catch {MessageBox.Show("无法打开新窗口");}finally{defer.Complete();}
        };
        if(!home){
            await core.AddScriptToExecuteOnDocumentCreatedAsync(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"lecture.js")));
            core.SourceChanged+=(s,e)=>{
                send.Enabled=OnPan();
                if(staged==null)status.Text=view.Source==null?"正在加载…":view.Source.Host;
            };
            core.ContainsFullScreenElementChanged+=(s,e)=>{
                bool full=core.ContainsFullScreenElement;
                bar.Visible=!full;
                FormBorderStyle=full?FormBorderStyle.None:FormBorderStyle.Sizable;
                WindowState=full?FormWindowState.Maximized:FormWindowState.Normal;
            };
            core.WebMessageReceived+=(s,e)=>{
                if(!OnPan()||new Uri(e.Source).GetLeftPart(UriPartial.Authority)!=Pan || staged==null)return;
                string msg=e.WebMessageAsJson;
                if(msg=="\"ready\"")status.Text="请在下方云盘点「上传 → 文件」选用 "+Path.GetFileName(staged)+"，或拖动此处到文件区";
                if(msg=="\"sent\"")status.Text="已交给交大云盘，进度和结果请看下方传输列表。";
                if(msg=="\"error\"")status.Text="无法自动选择。可将此处的文件拖入云盘目录。";
            };
        }
    }
    bool OnPan(){Uri uri;return view.CoreWebView2!=null && Uri.TryCreate(view.CoreWebView2.Source,UriKind.Absolute,out uri) && uri.GetLeftPart(UriPartial.Authority)==Pan;}
    void OpenCampus(string route){
        if(route=="/native/local" || route=="/native/cloud" || route=="/native/vault"){
            using(var dlg=new FolderBrowserDialog()){
                dlg.Description="选择保存课程资料的文件夹";
                if(dlg.ShowDialog(this)==DialogResult.OK){
                    var value=Convert.ToBase64String(Encoding.UTF8.GetBytes(dlg.SelectedPath));
                    view.CoreWebView2.ExecuteScriptAsync("setDirectory('"+route.Substring(8)+"','"+value+"')");
                }
            }
            return;
        }
        if(route=="/native/pan"){Child(Pan+"/","交大云盘",null);return;}
        if(route=="/native/recordings"){Child(Canvas+"/accounts/1/external_tools/3136?launch_type=global_navigation","录播空间",null);return;}
        var v=Regex.Match(route,@"^/native/video/(\d+)/(\d+)$");
        if(v.Success){Child(Canvas+"/courses/"+v.Groups[1].Value+"/external_tools/"+v.Groups[2].Value,"课程录屏",null);return;}
        var f=Regex.Match(route,@"^/native/upload/(f[0-9]+(?:-[0-9]+)?|[a-f0-9]{24})$");
        if(f.Success)Child(Pan+"/","交大云盘",f.Groups[1].Value);
    }
    async void Child(string url,string title,string key){
        var w=new ZhiKe(false);w.Text="知课 · "+title;w.Show(this);
        try{
            await w.Init();w.view.Source=new Uri(url);
            if(key!=null)await w.Stage(key);
        }catch(Exception){if(!w.IsDisposed)w.status.Text="加载失败，请检查课程文件权限和网络连接后重试。";}
    }
    async Task Stage(string key){
        status.Text="正在准备课程文件…";
        using(var res=await Post("cloudFile","{\"key\":\""+key+"\"}")){
            res.EnsureSuccessStatusCode();
            string name=Encoding.UTF8.GetString(Convert.FromBase64String(System.Linq.Enumerable.First(res.Headers.GetValues("X-ZhiKe-Name"))));
            foreach(char c in Path.GetInvalidFileNameChars())name=name.Replace(c,'_');
            name=name.Trim().TrimEnd('.');
            if(name.Length==0||IsDisposed)return;
            folder=Path.Combine(Path.GetTempPath(),"ZhiKe-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            string path=Path.Combine(folder,name);
            try{
                using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true))
                    await res.Content.CopyToAsync(output);
            }finally{if(IsDisposed)Cleanup();}
            if(IsDisposed)return;
            staged=path;send.Visible=true;send.Enabled=OnPan();
            status.Text="登录并进入目标文件夹，再点「使用此文件」 · "+name;
            status.Cursor=Cursors.Hand;
        }
    }
    async Task Arm(){
        if(!OnPan()||staged==null)return;
        if(MessageBox.Show(this,"将 "+Path.GetFileName(staged)+" 交给当前登录的交大云盘账号。请确认目标目录和资料分享权限。","上传到交大云盘",MessageBoxButtons.OKCancel,MessageBoxIcon.Question)!=DialogResult.OK)return;
        try{
            var core=view.CoreWebView2;
            var installed=await core.ExecuteScriptAsync(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"handoff.js")));
            if(!OnPan()||installed!="true")return;
            var handle=engine.CreateWebFileSystemFileHandle(staged,CoreWebView2FileSystemHandlePermission.ReadOnly);
            core.PostWebMessageAsJson("\"zhike-file\"",new List<object>{handle});
        }catch{status.Text="请将此处的文件拖入云盘目录。";}
    }
    void Cleanup(){
        if(folder!=null)try{Directory.Delete(folder,true);}catch(IOException){}catch(UnauthorizedAccessException){}
    }
}
