package ai.aethersy.lara;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.appcompat.app.AppCompatActivity;

/**
 * Lara Harness su Android: si collega direttamente al TUO account Aethersy.
 *
 * Niente indirizzi da scrivere: l'app apre platform.aethersy.online/harness. Se non hai fatto
 * l'accesso, lo fai con email, Google o GitHub. Google vieta il login dentro le WebView, quindi
 * i login social si aprono nel browser e tornano qui con un codice usa-e-getta
 * (laraharness://platform/login?codice=…), scambiato con la sessione nella WebView.
 * Da /harness apri il Lara Harness dei tuoi computer collegati (anche fuori casa).
 */
public class MainActivity extends AppCompatActivity {

    private static final String PIATTAFORMA = "https://platform.aethersy.online";
    private static final String HOME = PIATTAFORMA + "/harness";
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
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest richiesta) {
                Uri url = richiesta.getUrl();
                String host = url.getHost() == null ? "" : url.getHost();
                String percorso = url.getPath() == null ? "" : url.getPath();
                // Login Google/GitHub: nel browser, poi si torna qui.
                if (host.equals("platform.aethersy.online") && percorso.startsWith("/api/auth/social/") && !percorso.endsWith("/callback")) {
                    String sep = url.getQuery() == null ? "?" : "&";
                    apriFuori(url.toString() + sep + "app=harness");
                    return true;
                }
                if (host.endsWith("aethersy.online")) return false;
                // Link esterni: nel browser.
                apriFuori(url.toString());
                return true;
            }
        });

        String daLink = ritorno(getIntent());
        web.loadUrl(daLink != null ? daLink : HOME);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String daLink = ritorno(intent);
        if (daLink != null) web.loadUrl(daLink);
    }

    /** laraharness://platform/login?codice=… → pagina che crea la sessione nella WebView. */
    private String ritorno(Intent intent) {
        if (intent == null || intent.getData() == null) return null;
        Uri d = intent.getData();
        if (!"laraharness".equals(d.getScheme())) return null;
        String codice = d.getQueryParameter("codice");
        if (codice == null || !codice.matches("[a-f0-9]{48}")) return null;
        return PIATTAFORMA + "/api/auth/app-ritorno?codice=" + codice + "&dopo=harness";
    }

    private void apriFuori(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
            // nessun browser
        }
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "I miei computer");
        menu.add(0, 2, 0, "Ricarica");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem voce) {
        if (voce.getItemId() == 1) {
            web.loadUrl(HOME);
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
