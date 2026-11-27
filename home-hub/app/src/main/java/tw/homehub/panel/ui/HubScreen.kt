package tw.homehub.panel.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import tw.homehub.panel.AuthState
import tw.homehub.panel.HubViewModel
import tw.homehub.panel.Prefs
import tw.homehub.panel.home.DeviceKind
import tw.homehub.panel.home.DeviceState
import tw.homehub.panel.home.RoomInfo
import tw.homehub.panel.scenes.DEFAULT_SCENES
import tw.homehub.panel.scenes.Scene
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun HubScreen(
    vm: HubViewModel,
    prefs: Prefs,
    onVoice: () -> Unit,
    onKioskChanged: () -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onOpenAppSettings: () -> Unit,
) {
    val auth by vm.auth.collectAsStateWithLifecycle()
    Box(Modifier.fillMaxSize().background(Bg)) {
        when (auth) {
            AuthState.CHECKING -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
            AuthState.NEEDED -> ConnectScreen(onConnect = { vm.requestAuth() })
            AuthState.GRANTED -> Dashboard(vm, prefs, onVoice, onKioskChanged, onOpenOverlaySettings, onOpenAppSettings)
        }
    }
}

@Composable
private fun ConnectScreen(onConnect: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("🏠", fontSize = 96.sp)
        Spacer(Modifier.height(16.dp))
        Text("家庭中控", style = MaterialTheme.typography.headlineLarge)
        Spacer(Modifier.height(12.dp))
        Text(
            "第一次使用：請連結你的 Google Home 帳號，\n並在畫面中勾選要讓這個 App 控制的家和設備。",
            style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center, color = Muted,
        )
        Spacer(Modifier.height(32.dp))
        Button(onClick = onConnect, modifier = Modifier.height(72.dp).width(360.dp)) {
            Text("連結 Google Home", style = MaterialTheme.typography.titleLarge)
        }
    }
}

@Composable
private fun Dashboard(
    vm: HubViewModel,
    prefs: Prefs,
    onVoice: () -> Unit,
    onKioskChanged: () -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onOpenAppSettings: () -> Unit,
) {
    val rooms by vm.rooms.collectAsStateWithLifecycle()
    val devices by vm.devices.collectAsStateWithLifecycle()
    val selected by vm.selectedRoom.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val runningScene by vm.runningScene.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    var showSettings by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { vm.messages.collect { snackbar.showSnackbar(it) } }

    Scaffold(snackbarHost = { SnackbarHost(snackbar) }, containerColor = Bg) { pad ->
        BoxWithConstraints(Modifier.padding(pad).fillMaxSize()) {
            val wide = maxWidth >= 720.dp
            Column(Modifier.fillMaxSize()) {
                TopBar(
                    wide = wide,
                    runningScene = runningScene,
                    loading = loading,
                    onScene = { vm.runSceneNow(it) },
                    onVoice = onVoice,
                    onRefresh = { vm.refresh() },
                    onSettings = { showSettings = true },
                )
                if (wide) {
                    Row(Modifier.fillMaxSize()) {
                        RoomRail(rooms, devices.values, selected, vm::selectRoom)
                        DeviceGrid(vm, rooms, devices.values, selected, loading)
                    }
                } else {
                    RoomChips(rooms, selected, vm::selectRoom)
                    DeviceGrid(vm, rooms, devices.values, selected, loading)
                }
            }
        }
    }

    if (showSettings) {
        SettingsDialog(
            prefs = prefs,
            onDismiss = { showSettings = false },
            onKioskChanged = onKioskChanged,
            onOpenOverlaySettings = onOpenOverlaySettings,
            onOpenAppSettings = onOpenAppSettings,
            onReauthorize = { showSettings = false; vm.requestAuth(force = true) },
        )
    }
}

@Composable
private fun TopBar(
    wide: Boolean,
    runningScene: String?,
    loading: Boolean,
    onScene: (Scene) -> Unit,
    onVoice: () -> Unit,
    onRefresh: () -> Unit,
    onSettings: () -> Unit,
) {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(10_000)
        }
    }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column {
            Text(SimpleDateFormat("HH:mm", Locale.TAIWAN).format(Date(now)), style = MaterialTheme.typography.headlineLarge)
            if (wide) {
                Text(SimpleDateFormat("M月d日 EEEE", Locale.TAIWAN).format(Date(now)), color = Muted)
            }
        }
        Spacer(Modifier.width(20.dp))
        Row(
            Modifier.weight(1f).horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            for (scene in DEFAULT_SCENES) {
                FilledTonalButton(
                    onClick = { onScene(scene) },
                    enabled = runningScene == null,
                    modifier = Modifier.height(64.dp),
                    contentPadding = PaddingValues(horizontal = 22.dp),
                ) {
                    if (runningScene == scene.name) {
                        CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 3.dp)
                        Spacer(Modifier.width(8.dp))
                    }
                    Text("${scene.emoji} ${scene.name}", style = MaterialTheme.typography.titleMedium)
                }
            }
        }
        IconTextButton("🎤", onVoice)
        IconTextButton(if (loading) "⏳" else "🔄", onRefresh)
        IconTextButton("⚙️", onSettings)
    }
}

@Composable
private fun IconTextButton(emoji: String, onClick: () -> Unit) {
    Box(
        Modifier.padding(start = 6.dp).size(60.dp).clip(RoundedCornerShape(30.dp))
            .background(OffColor).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(emoji, fontSize = 26.sp) }
}

@Composable
private fun RoomRail(
    rooms: List<RoomInfo>,
    devices: Collection<DeviceState>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    val all = listOf(RoomInfo(RoomInfo.ALL, "全部")) + rooms
    LazyColumn(
        Modifier.width(190.dp).fillMaxHeight().padding(start = 12.dp, end = 4.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(all, key = { it.id }) { room ->
            val count = if (room.id == RoomInfo.ALL) devices.size else devices.count { it.roomId == room.id }
            val onCount = devices.count { (room.id == RoomInfo.ALL || it.roomId == room.id) && it.isOn == true }
            val isSel = room.id == selected
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                    .background(if (isSel) CoolColor else CardBg)
                    .clickable { onSelect(room.id) }
                    .padding(horizontal = 16.dp, vertical = 14.dp),
            ) {
                Text(
                    room.name, style = MaterialTheme.typography.titleMedium,
                    color = if (isSel) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "$count 台・開著 $onCount",
                    color = if (isSel) MaterialTheme.colorScheme.onPrimary else Muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

@Composable
private fun RoomChips(rooms: List<RoomInfo>, selected: String, onSelect: (String) -> Unit) {
    val all = listOf(RoomInfo(RoomInfo.ALL, "全部")) + rooms
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (room in all) {
            val isSel = room.id == selected
            Box(
                Modifier.clip(RoundedCornerShape(24.dp)).background(if (isSel) CoolColor else CardBg)
                    .clickable { onSelect(room.id) }.padding(horizontal = 18.dp, vertical = 12.dp),
            ) {
                Text(
                    room.name,
                    color = if (isSel) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                    style = MaterialTheme.typography.titleMedium,
                )
            }
        }
    }
}

private val kindOrder = listOf(DeviceKind.AC, DeviceKind.LIGHT, DeviceKind.FAN, DeviceKind.VACUUM, DeviceKind.PLUG, DeviceKind.OTHER)

@Composable
private fun DeviceGrid(
    vm: HubViewModel,
    rooms: List<RoomInfo>,
    devices: Collection<DeviceState>,
    selected: String,
    loading: Boolean,
) {
    // 「全部」= 依房間分區顯示；選了房間 = 只顯示那個房間
    val sections: List<Pair<RoomInfo, List<DeviceState>>> =
        (if (selected == RoomInfo.ALL) rooms else rooms.filter { it.id == selected })
            .map { r -> r to devices.filter { it.roomId == r.id }.sortedWith(compareBy<DeviceState>({ kindOrder.indexOf(it.kind) }, { it.name })) }
            .filter { it.second.isNotEmpty() }

    if (sections.isEmpty()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (loading) CircularProgressIndicator()
            else Text(
                "還沒有設備。\n請先在 Google Home App 綁定品牌，\n再按 ⚙️ →「重新選擇授權的設備」。",
                textAlign = TextAlign.Center, color = Muted, style = MaterialTheme.typography.bodyLarge,
            )
        }
        return
    }

    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 320.dp),
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        for ((room, list) in sections) {
            if (selected == RoomInfo.ALL) {
                item(key = "h_${room.id}", span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        room.name, style = MaterialTheme.typography.headlineMedium,
                        modifier = Modifier.padding(top = 8.dp, start = 4.dp),
                    )
                }
            }
            items(list, key = { it.id }) { d -> DeviceCard(d, vm) }
        }
    }
}

@Composable
private fun SettingsDialog(
    prefs: Prefs,
    onDismiss: () -> Unit,
    onKioskChanged: () -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onOpenAppSettings: () -> Unit,
    onReauthorize: () -> Unit,
) {
    var kiosk by remember { mutableStateOf(prefs.kioskMode) }
    var autoStart by remember { mutableStateOf(prefs.autoStart) }
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = { TextButton(onClick = onDismiss) { Text("完成") } },
        title = { Text("設定") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                SettingRow("中控模式（螢幕常亮、全螢幕）", kiosk) {
                    kiosk = it; prefs.kioskMode = it; onKioskChanged()
                }
                SettingRow("開機自動開啟", autoStart) {
                    autoStart = it; prefs.autoStart = it
                }
                Text("開機自動開啟需要兩個系統權限：", color = Muted)
                OutlinedButton(onClick = onOpenOverlaySettings, modifier = Modifier.fillMaxWidth()) {
                    Text("① 允許「顯示在其他應用程式上層」")
                }
                OutlinedButton(onClick = onOpenAppSettings, modifier = Modifier.fillMaxWidth()) {
                    Text("② 小米：App 資訊 → 開啟「自啟動」")
                }
                HorizontalDivider()
                OutlinedButton(onClick = onReauthorize, modifier = Modifier.fillMaxWidth()) {
                    Text("重新選擇授權的設備（新增設備後按這裡）")
                }
            }
        },
    )
}

@Composable
private fun SettingRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
