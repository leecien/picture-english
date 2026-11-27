package tw.homehub.panel

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Settings

/**
 * 開機後自動打開中控 App。
 * Android 10 以上必須先在 App 設定裡開「顯示在其他應用程式上層」，否則系統會擋。
 * 小米／HyperOS 另外要開「自啟動」（安裝教學有寫）。
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!Prefs(context).autoStart) return
        if (!Settings.canDrawOverlays(context)) return
        context.startActivity(
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }
}
