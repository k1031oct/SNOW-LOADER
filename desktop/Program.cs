using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SnowLoaderDesktop;

/// <summary>
/// SNOW LOADER Windows スタンドアロン実行ラッパー (WebView2 単一バイナリ構成)
/// </summary>
internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new GameWindow());
    }
}

internal sealed class GameWindow : Form
{
    private readonly WebView2 _webView;
    private bool _isFullscreen;
    private FormWindowState _prevWindowState = FormWindowState.Normal;
    private FormBorderStyle _prevBorderStyle = FormBorderStyle.Sizable;
    private Rectangle _prevBounds;

    public GameWindow()
    {
        Text = "SNOW LOADER";
        ClientSize = new Size(1120, 820);
        MinimumSize = new Size(800, 600);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(11, 18, 32);
        KeyPreview = true;

        var exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if (exeIcon != null)
        {
            Icon = exeIcon;
        }

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.FromArgb(255, 11, 18, 32)
        };
        Controls.Add(_webView);

        Load += async (_, _) => await InitializeGameViewAsync();
        KeyDown += (_, e) =>
        {
            if (e.KeyCode == Keys.F11)
            {
                ToggleFullscreen();
                e.Handled = true;
            }
        };
    }

    private async Task InitializeGameViewAsync()
    {
        try
        {
            var userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SnowLoader",
                "WebView2Data"
            );

            var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;

            // 埋め込み済みの単一バンドルHTMLをセキュア仮想オリジンから直接レスポンスする
            core.AddWebResourceRequestedFilter("https://app.snowloader.local/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, args) =>
            {
                var asm = Assembly.GetExecutingAssembly();
                var stream = asm.GetManifestResourceStream("SnowLoader.bundle.html");
                if (stream != null)
                {
                    args.Response = core.Environment.CreateWebResourceResponse(
                        stream,
                        200,
                        "OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store"
                    );
                }
            };

            core.Navigate("https://app.snowloader.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                "WebView2 Runtime initialization failed:\n" + ex.Message,
                "SNOW LOADER",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            Close();
        }
    }

    private void ToggleFullscreen()
    {
        if (!_isFullscreen)
        {
            _prevWindowState = WindowState;
            _prevBorderStyle = FormBorderStyle;
            _prevBounds = Bounds;

            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = Screen.FromControl(this).Bounds;
            _isFullscreen = true;
        }
        else
        {
            FormBorderStyle = _prevBorderStyle;
            Bounds = _prevBounds;
            WindowState = _prevWindowState;
            _isFullscreen = false;
        }
    }
}
