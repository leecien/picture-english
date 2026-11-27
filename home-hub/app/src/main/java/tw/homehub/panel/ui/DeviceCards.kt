package tw.homehub.panel.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import tw.homehub.panel.HubViewModel
import tw.homehub.panel.home.AcMode
import tw.homehub.panel.home.DeviceKind
import tw.homehub.panel.home.DeviceState
import tw.homehub.panel.home.FanSpeed
import kotlin.math.roundToInt

@Composable
fun DeviceCard(d: DeviceState, vm: HubViewModel) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(CardBg).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        val hasPower = d.kind != DeviceKind.VACUUM && d.kind != DeviceKind.OTHER
        val onPower: ((Boolean) -> Unit)? = if (hasPower) ({ on: Boolean -> vm.power(d.id, on); Unit }) else null
        Header(d, onPower)

        when (d.kind) {
            DeviceKind.LIGHT, DeviceKind.PLUG -> d.levelPercent?.let { LevelSlider(d, it) { p -> vm.level(d.id, p) } }
            DeviceKind.AC -> AcControls(d, vm)
            DeviceKind.FAN -> FanControls(d, vm)
            DeviceKind.VACUUM -> VacuumControls(d, vm)
            DeviceKind.OTHER -> Text("這類設備暫不支援，請用原廠 App", color = Muted)
        }
    }
}

@Composable
private fun Header(d: DeviceState, onPower: ((Boolean) -> Unit)?) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(d.kind.emoji, fontSize = 34.sp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(d.name, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(statusLine(d), color = Muted, style = MaterialTheme.typography.bodyMedium)
        }
        if (onPower != null) {
            val on = d.isOn == true
            val accent = if (d.kind == DeviceKind.AC) CoolColor else OnColor
            Box(
                Modifier.size(width = 96.dp, height = 64.dp).clip(RoundedCornerShape(32.dp))
                    .background(if (on) accent else OffColor)
                    .clickable { onPower(!on) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (on) "開" else "關", fontSize = 26.sp,
                    color = if (on) Color(0xFF14181C) else MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

private fun statusLine(d: DeviceState): String = when (d.kind) {
    DeviceKind.AC -> buildString {
        append(if (d.isOn == true) (d.acMode?.label ?: "運轉中") else "關機")
        d.currentTempC?.let { append("・室溫 ${"%.1f".format(it)}°") }
    }
    DeviceKind.FAN -> if (d.isOn == true) "風速 ${d.fanSpeed?.label ?: d.fanPercent?.let { "$it%" } ?: "-"}" else "關閉"
    DeviceKind.VACUUM -> d.vacuumStatus ?: "未知"
    DeviceKind.LIGHT, DeviceKind.PLUG -> when (d.isOn) {
        true -> d.levelPercent?.let { "開・$it%" } ?: "開"
        false -> "關"
        null -> "離線"
    }
    DeviceKind.OTHER -> d.kind.label
}

@Composable
private fun LevelSlider(d: DeviceState, level: Int, onSet: (Int) -> Unit) {
    var local by remember(d.id, level) { mutableFloatStateOf(level.toFloat()) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("☀️", fontSize = 22.sp)
        Slider(
            value = local,
            onValueChange = { local = it },
            onValueChangeFinished = { onSet(local.roundToInt()) },
            valueRange = 1f..100f,
            modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            colors = SliderDefaults.colors(thumbColor = OnColor, activeTrackColor = OnColor),
        )
        Text("${local.roundToInt()}%", style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(56.dp))
    }
}

@Composable
private fun AcControls(d: DeviceState, vm: HubViewModel) {
    val target = d.targetTempC ?: 26f
    // 溫度：大大的 − 26° ＋
    Row(verticalAlignment = Alignment.CenterVertically) {
        BigButton("−", Modifier.weight(1f)) { vm.temp(d.id, target - 1f) }
        Text(
            if (d.targetTempC != null) "${target.roundToInt()}°" else "--°",
            fontSize = 56.sp, color = CoolColor,
            modifier = Modifier.weight(1.3f), textAlign = TextAlign.Center,
        )
        BigButton("＋", Modifier.weight(1f)) { vm.temp(d.id, target + 1f) }
    }
    Choices(
        options = listOf(AcMode.COOL, AcMode.DRY, AcMode.FAN, AcMode.AUTO, AcMode.HEAT),
        selected = if (d.isOn == true) d.acMode else null,
        label = { it.label },
        onPick = { vm.acMode(d.id, it) },
    )
    if (d.hasFanControl) {
        Choices(
            options = listOf(FanSpeed.AUTO, FanSpeed.LOW, FanSpeed.MEDIUM, FanSpeed.HIGH),
            selected = d.fanSpeed,
            label = { "風 " + it.label },
            onPick = { vm.fanSpeed(d.id, it) },
        )
    }
}

@Composable
private fun FanControls(d: DeviceState, vm: HubViewModel) {
    Choices(
        options = listOf(FanSpeed.LOW, FanSpeed.MEDIUM, FanSpeed.HIGH, FanSpeed.AUTO),
        selected = if (d.isOn == true) d.fanSpeed else null,
        label = { it.label },
        onPick = { vm.fanSpeed(d.id, it) },
    )
    d.fanPercent?.let { p ->
        var local by remember(d.id, p) { mutableFloatStateOf(p.toFloat()) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("🌀", fontSize = 22.sp)
            Slider(
                value = local,
                onValueChange = { local = it },
                onValueChangeFinished = { vm.fanPercent(d.id, local.roundToInt()) },
                valueRange = 0f..100f,
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
            Text("${local.roundToInt()}%", style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(56.dp))
        }
    }
}

@Composable
private fun VacuumControls(d: DeviceState, vm: HubViewModel) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        BigButton("▶ 開始", Modifier.weight(1f), highlight = d.vacuumStatus == "清掃中") { vm.vacuumStart(d.id) }
        BigButton("⏸ 暫停", Modifier.weight(1f), highlight = d.vacuumStatus == "已暫停") { vm.vacuumPause(d.id) }
        BigButton("🏠 回充", Modifier.weight(1f), highlight = d.vacuumStatus == "回充中") { vm.vacuumDock(d.id) }
    }
    Text("指定房間、拖地等進階功能請用原廠 App", color = Muted, style = MaterialTheme.typography.bodyMedium)
}

@Composable
private fun BigButton(text: String, modifier: Modifier = Modifier, highlight: Boolean = false, onClick: () -> Unit) {
    Box(
        modifier.height(64.dp).clip(RoundedCornerShape(18.dp))
            .background(if (highlight) CoolColor else OffColor)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text, fontSize = 22.sp,
            color = if (highlight) Color(0xFF14181C) else MaterialTheme.colorScheme.onSurface,
        )
    }
}

/** 一排選項按鈕（模式、風速）。 */
@Composable
private fun <T> Choices(options: List<T>, selected: T?, label: (T) -> String, onPick: (T) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (o in options) ChoiceButton(label(o), o == selected) { onPick(o) }
    }
}

@Composable
private fun RowScope.ChoiceButton(text: String, isSelected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.weight(1f).height(52.dp).clip(RoundedCornerShape(14.dp))
            .background(if (isSelected) CoolColor else OffColor)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text, style = MaterialTheme.typography.labelLarge, maxLines = 1,
            color = if (isSelected) Color(0xFF14181C) else MaterialTheme.colorScheme.onSurface,
        )
    }
}
