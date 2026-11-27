package tw.homehub.panel

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import tw.homehub.panel.ui.HubScreen
import tw.homehub.panel.ui.HubTheme

class MainActivity : ComponentActivity() {

    private val vm: HubViewModel by viewModels()
    private lateinit var prefs: Prefs

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)

        // Google Home 授權畫面需要在 onCreate 就先註冊
        (application as HubApp).repository.registerPermissionCaller(this)

        // 平板固定橫放；手機照手機的方向
        if (resources.configuration.smallestScreenWidthDp >= 600) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }

        setContent {
            HubTheme {
                HubScreen(
                    vm = vm,
                    prefs = prefs,
                    onVoice = ::launchAssistant,
                    onKioskChanged = { applyKiosk() },
                    onOpenOverlaySettings = ::openOverlaySettings,
                    onOpenAppSettings = ::openAppSettings,
                )
            }
        }
        vm.checkAuth()
    }

    override fun onResume() {
        super.onResume()
        applyKiosk()
        vm.startPolling()
        vm.refreshIfGranted()
    }

    override fun onPause() {
        super.onPause()
        vm.stopPolling()
    }

    /** 中控模式：螢幕常亮 + 隱藏狀態列（從邊緣滑一下可以叫出來）。 */
    private fun applyKiosk() {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (prefs.kioskMode) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    /** 🎤 按鈕：叫出 Google 助理 / Gemini（跟說「OK Google」一樣）。 */
    private fun launchAssistant() {
        val intents = listOf(
            Intent(Intent.ACTION_VOICE_COMMAND),
            Intent(Intent.ACTION_ASSIST),
        )
        for (i in intents) {
            try {
                startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return
            } catch (_: ActivityNotFoundException) {
            }
        }
        Toast.makeText(this, "找不到 Google 助理，請確認已安裝 Google App", Toast.LENGTH_LONG).show()
    }

    private fun openOverlaySettings() {
        startActivity(
            Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
        )
    }

    /** 小米「自啟動」開關在 App 資訊頁裡。 */
    private fun openAppSettings() {
        startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
        )
    }
}
