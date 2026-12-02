package ai.aethersy.lara;

import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;

/**
 * Lara Harness su Android: un contenitore per il web UI di Lara.
 *
 * Il harness gira dove lo hai avviato (il tuo computer o un server); questa app
 * lo apre a tutto schermo. Nessuna credenziale viene salvata: solo l'indirizzo
 * dell'ultimo server usato, nell'archivio privato dell'app.
 */
public class MainActivity extends AppCompatActivity {

    private static final String PREFS = "lara_harness";
    private static final String CHIAVE_URL = "ultimo_url";
    private WebView web;

    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());

        String salvato = prefs().getString(CHIAVE_URL, "");
        if (salvato == null || salvato.isEmpty()) {
            chiediIndirizzo();
        } else {
            web.loadUrl(salvato);
        }
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    /** Chiede l'indirizzo del Lara Harness in rete (es. http://192.168.1.20:8080). */
    private void chiediIndirizzo() {
        EditText campo = new EditText(this);
        campo.setHint("http://192.168.1.20:8080");
        campo.setText(prefs().getString(CHIAVE_URL, ""));
        new AlertDialog.Builder(this)
                .setTitle("Lara Harness")
                .setMessage("Scrivi l'indirizzo del computer dove hai avviato Lara Harness.")
                .setView(campo)
                .setPositiveButton("Apri", (d, w) -> {
                    String url = campo.getText().toString().trim();
                    if (!url.startsWith("http://") && !url.startsWith("https://")) {
                        url = "http://" + url;
                    }
                    prefs().edit().putString(CHIAVE_URL, url).apply();
                    web.loadUrl(url);
                })
                .setNegativeButton("Annulla", null)
                .show();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Cambia indirizzo");
        menu.add(0, 2, 0, "Ricarica");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem voce) {
        if (voce.getItemId() == 1) {
            chiediIndirizzo();
            return true;
        }
        if (voce.getItemId() == 2) {
            web.reload();
            return true;
        }
        return super.onOptionsItemSelected(voce);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
