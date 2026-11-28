package app.declutter.cables

import android.app.Activity
import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Lets the UI open Android's print dialog. window.print does nothing in the app WebView
 * (decl-blr.65), so the UI calls window.AndroidPrint.printHtml(html, jobName, layout).
 * Only the app's own pages can reach this object. The HTML is rendered in a separate,
 * off-screen WebView that has JavaScript disabled and no bridge, then handed to PrintManager.
 */
class PrintBridge(private val activity: Activity) {
  @JavascriptInterface
  fun isAvailable(): Boolean = activity.getSystemService(Context.PRINT_SERVICE) is PrintManager

  /** layout is "sticker" (50 x 30 mm landscape) or "sheet" (A4 portrait). Returns true if the dialog was requested. */
  @JavascriptInterface
  fun printHtml(html: String, jobName: String, layout: String): Boolean {
    if (html.length > 2_000_000) return false
    activity.runOnUiThread {
      val web = WebView(activity)
      web.settings.javaScriptEnabled = false
      web.settings.allowFileAccess = false
      web.settings.allowContentAccess = false
      web.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
          val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
          val media = if (layout == "sticker") {
            PrintAttributes.MediaSize("cables_sticker", "50 x 30 mm", 1969, 1181) // thousandths of an inch
          } else {
            PrintAttributes.MediaSize.ISO_A4
          }
          val attributes = PrintAttributes.Builder()
            .setMediaSize(media)
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .build()
          manager.print(jobName.take(60), view.createPrintDocumentAdapter(jobName.take(60)), attributes)
        }
      }
      web.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
    return true
  }
}
