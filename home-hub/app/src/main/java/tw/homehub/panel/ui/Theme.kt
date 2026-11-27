package tw.homehub.panel.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Bg = Color(0xFF101418)
val CardBg = Color(0xFF1B2128)
val OnColor = Color(0xFFFFB74D)      // 開啟：暖橘色
val CoolColor = Color(0xFF4FC3F7)    // 冷氣：藍色
val OffColor = Color(0xFF2C343D)
val Muted = Color(0xFF9AA5B1)

private val colors = darkColorScheme(
    primary = CoolColor,
    onPrimary = Color(0xFF00243A),
    secondary = OnColor,
    background = Bg,
    surface = CardBg,
    surfaceVariant = OffColor,
    onSurface = Color(0xFFE8EDF2),
    onSurfaceVariant = Muted,
)

// 字都放大一點，平板站遠也看得到
private val type = Typography(
    headlineLarge = TextStyle(fontSize = 40.sp, fontWeight = FontWeight.Bold),
    headlineMedium = TextStyle(fontSize = 30.sp, fontWeight = FontWeight.Bold),
    titleLarge = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 18.sp),
    bodyMedium = TextStyle(fontSize = 16.sp),
    labelLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun HubTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, typography = type, content = content)
}
