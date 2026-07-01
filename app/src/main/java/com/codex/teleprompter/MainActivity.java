package com.codex.teleprompter;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.OpenableColumns;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.ConsoleMessage;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String TAG = "LukeTeleprompter";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int DOCUMENT_IMPORT_REQUEST = 1002;
    private ValueCallback<Uri[]> filePathCallback;
    private WebView webView;
    private String pendingImportScript;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        webView = new WebView(this);
        webView.clearCache(true);
        setContentView(webView);
        configureWebView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView webView) {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                deliverPendingImport(8);
            }
        });
        webView.addJavascriptInterface(new AndroidBridge(this), "AndroidBridge");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, "web console: " + consoleMessage.message());
                return true;
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("导入提示")
                        .setMessage(message)
                        .setPositiveButton("知道了", (dialog, which) -> result.confirm())
                        .setOnCancelListener(dialog -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                Intent intent = createImportIntent();
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择提词文档"), FILE_CHOOSER_REQUEST);
                } catch (Exception error) {
                    MainActivity.this.filePathCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    public static class AndroidBridge {
        private final MainActivity activity;

        AndroidBridge(MainActivity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public void enterFullscreen() {
            activity.runOnUiThread(() -> {
                activity.hideKeyboard();
                activity.hideSystemUi();
            });
        }

        @JavascriptInterface
        public void openDocument() {
            activity.runOnUiThread(() -> {
                Log.d(TAG, "openDocument requested from JavaScript");
                Intent intent = activity.createImportIntent();
                try {
                    activity.startActivityForResult(Intent.createChooser(intent, "选择提词文档"), DOCUMENT_IMPORT_REQUEST);
                } catch (Exception error) {
                    Toast.makeText(activity, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public boolean saveDocx(String filename, String base64) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                String safeName = filename == null || filename.trim().isEmpty() ? "提词稿.docx" : filename;
                if (!safeName.endsWith(".docx")) safeName = safeName + ".docx";

                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    ContentResolver resolver = activity.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream output = resolver.openOutputStream(uri)) {
                        if (output == null) return false;
                        output.write(data);
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists() && !dir.mkdirs()) return false;
                    try (OutputStream output = new FileOutputStream(new File(dir, safeName))) {
                        output.write(data);
                    }
                }

                activity.runOnUiThread(() -> Toast.makeText(activity, "已导出到下载目录", Toast.LENGTH_SHORT).show());
                return true;
            } catch (Exception error) {
                activity.runOnUiThread(() -> Toast.makeText(activity, "导出失败", Toast.LENGTH_SHORT).show());
                return false;
            }
        }
    }

    private String getDisplayName(Uri uri) {
        String name = null;
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) name = cursor.getString(index);
            }
        } catch (Exception ignored) {
            // Fall through to the URI fallback below.
        }
        if (name == null || name.trim().isEmpty()) {
            String path = uri.getPath();
            int slash = path == null ? -1 : path.lastIndexOf('/');
            name = slash >= 0 ? path.substring(slash + 1) : "导入文档.docx";
        }
        return name;
    }

    private String readBase64(Uri uri) throws Exception {
        try (InputStream input = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("无法读取文件");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }
            return Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
        }
    }

    private void importDocumentFromUri(Uri uri) {
        try {
            String filename = getDisplayName(uri);
            String base64 = readBase64(uri);
            Log.d(TAG, "importing document: " + filename + ", base64 chars=" + base64.length());
            String script = "window.receiveAndroidDocument("
                    + JSONObject.quote(filename)
                    + ","
                    + JSONObject.quote(base64)
                    + ")";
            pendingImportScript = script;
            deliverPendingImport(8);
        } catch (Exception error) {
            Log.e(TAG, "import failed", error);
            Toast.makeText(this, "导入失败", Toast.LENGTH_SHORT).show();
        }
    }

    private void deliverPendingImport(int attemptsLeft) {
        if (pendingImportScript == null || webView == null || attemptsLeft <= 0) return;

        webView.postDelayed(() -> {
            if (pendingImportScript == null) return;

            String script = "(function(){"
                    + "if (typeof window.receiveAndroidDocument !== 'function') return 'missing';"
                    + pendingImportScript
                    + "; return 'ok';"
                    + "})()";

            webView.evaluateJavascript(script, result -> {
                Log.d(TAG, "import evaluate result=" + result + ", attemptsLeft=" + attemptsLeft);
                if ("\"ok\"".equals(result)) {
                    pendingImportScript = null;
                } else {
                    deliverPendingImport(attemptsLeft - 1);
                }
            });
        }, 250);
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        );
    }

    private void hideKeyboard() {
        View view = getCurrentFocus();
        if (view == null) view = getWindow().getDecorView();
        InputMethodManager manager = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (manager != null) manager.hideSoftInputFromWindow(view.getWindowToken(), 0);
    }

    private Intent createImportIntent() {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        return intent;
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri returnedUri = data == null ? null : data.getData();
        Log.d(
                TAG,
                "activity result requestCode=" + requestCode
                        + ", resultCode=" + resultCode
                        + ", uri=" + returnedUri
                        + ", hasFileCallback=" + (filePathCallback != null)
        );

        if (requestCode == DOCUMENT_IMPORT_REQUEST) {
            Log.d(TAG, "document import result: resultCode=" + resultCode + ", data=" + data);
            if (resultCode == RESULT_OK && returnedUri != null) {
                importDocumentFromUri(returnedUri);
            }
            return;
        }

        if (requestCode != FILE_CHOOSER_REQUEST || filePathCallback == null) return;

        Uri[] results = null;
        if (resultCode == RESULT_OK) {
            if (returnedUri != null) {
                importDocumentFromUri(returnedUri);
                results = new Uri[]{returnedUri};
            }
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }
}
