using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ChannelStudio.Desktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm());
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly WebView2 _web = new WebView2 { Dock = DockStyle.Fill };

        public MainForm()
        {
            Text = "DB15 Channel Studio — محرر قنوات الرسيفر";
            var ico = Path.Combine(AppContext.BaseDirectory, "app.ico");
            if (File.Exists(ico)) Icon = new System.Drawing.Icon(ico);
            else
            {
                using var s = typeof(MainForm).Assembly.GetManifestResourceStream("app.ico");
                if (s != null) Icon = new System.Drawing.Icon(s);
            }
            Width = 1440;
            Height = 980;
            MinimumSize = new System.Drawing.Size(900, 600);
            StartPosition = FormStartPosition.CenterScreen;
            Controls.Add(_web);
            Load += async (_, __) => await Boot();
        }

        private async System.Threading.Tasks.Task Boot()
        {
            var dataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SunplusChannelStudio");
            Directory.CreateDirectory(dataDir);
            var htmlPath = Path.Combine(dataDir, "index.html");

            using (var stream = typeof(MainForm).Assembly.GetManifestResourceStream("app.html"))
            {
                if (stream == null) { MessageBox.Show("app.html resource missing"); Close(); return; }
                using var reader = new StreamReader(stream, Encoding.UTF8);
                File.WriteAllText(htmlPath, reader.ReadToEnd(), new UTF8Encoding(false));
            }

            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDir, "webview"));
            await _web.EnsureCoreWebView2Async(env);
            var core = _web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.DownloadStarting += (_, e) =>
            {
                var name = string.IsNullOrWhiteSpace(e.ResultFilePath)
                    ? "db-new.bin"
                    : Path.GetFileName(e.ResultFilePath);
                var target = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", name);
                e.ResultFilePath = target;
                e.Handled = true;
                MessageBox.Show("اتحفظ الملف في: " + target, "تم التنزيل",
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
            };
            _web.Source = new Uri(htmlPath);
        }
    }
}
