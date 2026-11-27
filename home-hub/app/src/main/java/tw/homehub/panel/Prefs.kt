package tw.homehub.panel

import android.content.Context

/** App 的小設定（存在平板本機）。 */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("hub_prefs", Context.MODE_PRIVATE)

    /** 中控模式：螢幕常亮 + 全螢幕 */
    var kioskMode: Boolean
        get() = sp.getBoolean("kiosk", true)
        set(v) = sp.edit().putBoolean("kiosk", v).apply()

    /** 開機自動開啟 */
    var autoStart: Boolean
        get() = sp.getBoolean("autostart", true)
        set(v) = sp.edit().putBoolean("autostart", v).apply()
}
