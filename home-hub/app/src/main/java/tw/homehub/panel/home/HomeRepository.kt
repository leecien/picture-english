package tw.homehub.panel.home

import android.content.Context
import androidx.activity.ComponentActivity
import com.google.home.FactoryRegistry
import com.google.home.Home
import com.google.home.HomeClient
import com.google.home.HomeConfig
import com.google.home.HomeDevice
import com.google.home.PermissionsResultStatus
import com.google.home.PermissionsState
import com.google.home.matter.standard.AirPurifierDevice
import com.google.home.matter.standard.ColorTemperatureLightDevice
import com.google.home.matter.standard.DimmableLightDevice
import com.google.home.matter.standard.DimmablePlugInUnitDevice
import com.google.home.matter.standard.ExtendedColorLightDevice
import com.google.home.matter.standard.FanControl
import com.google.home.matter.standard.FanControlTrait
import com.google.home.matter.standard.FanDevice
import com.google.home.matter.standard.LevelControl
import com.google.home.matter.standard.LevelControlTrait
import com.google.home.matter.standard.OnOff
import com.google.home.matter.standard.OnOffLightDevice
import com.google.home.matter.standard.OnOffPluginUnitDevice
import com.google.home.matter.standard.RoboticVacuumCleanerDevice
import com.google.home.matter.standard.RoomAirConditionerDevice
import com.google.home.matter.standard.RvcOperationalState
import com.google.home.matter.standard.RvcRunMode
import com.google.home.matter.standard.Thermostat
import com.google.home.matter.standard.ThermostatDevice
import com.google.home.matter.standard.ThermostatTrait
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * 所有跟 Google Home APIs 打交道的程式都在這個檔案。
 * 如果 Google 改了 API、編譯出錯，通常只要改這裡。
 */
class HomeRepository(context: Context) {

    private val registry = FactoryRegistry(
        types = listOf(
            OnOffLightDevice, DimmableLightDevice, ColorTemperatureLightDevice, ExtendedColorLightDevice,
            OnOffPluginUnitDevice, DimmablePlugInUnitDevice,
            ThermostatDevice, RoomAirConditionerDevice,
            FanDevice, AirPurifierDevice,
            RoboticVacuumCleanerDevice,
        ),
        traits = listOf(
            OnOff, LevelControl, Thermostat, FanControl, RvcOperationalState, RvcRunMode,
        ),
    )

    private val client: HomeClient = Home.getClient(
        context,
        HomeConfig(coroutineContext = Dispatchers.IO, factoryRegistry = registry),
    )

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val devices = mutableMapOf<String, HomeDevice>()

    private val _rooms = MutableStateFlow<List<RoomInfo>>(emptyList())
    val rooms = _rooms.asStateFlow()

    private val _states = MutableStateFlow<Map<String, DeviceState>>(emptyMap())
    val states = _states.asStateFlow()

    private val _messages = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val messages = _messages.asSharedFlow()

    // ───────────── 授權 ─────────────

    /** 必須在 Activity.onCreate 呼叫（Activity 還沒 STARTED 之前）。 */
    fun registerPermissionCaller(activity: ComponentActivity) {
        client.registerActivityResultCallerForPermissions(activity)
    }

    suspend fun hasPermission(): Boolean =
        client.hasPermissions().first() == PermissionsState.GRANTED

    /** forceLaunch = true：已授權過也重新跳出畫面（用來新增授權的設備）。 */
    suspend fun requestPermission(forceLaunch: Boolean = false): Boolean =
        client.requestPermissions(forceLaunch = forceLaunch).status == PermissionsResultStatus.SUCCESS

    // ───────────── 讀取房間與設備 ─────────────

    suspend fun refresh() {
        val structures = client.structures().list().toList()
        val multiHome = structures.size > 1
        val roomList = mutableListOf<RoomInfo>()
        val newStates = mutableMapOf<String, DeviceState>()
        devices.clear()

        for (structure in structures) {
            val roomIds = mutableSetOf<String>()
            for (room in structure.rooms().list()) {
                val name = if (multiHome) "${structure.name}・${room.name}" else room.name
                roomList += RoomInfo(room.id.toString(), name)
                roomIds += room.id.toString()
            }
            for (device in structure.devices().list()) {
                val id = device.id.toString()
                devices[id] = device
                val roomId = device.roomId?.toString()?.takeIf { it in roomIds } ?: RoomInfo.NONE
                newStates[id] = readState(device, roomId)
            }
        }
        if (newStates.values.any { it.roomId == RoomInfo.NONE }) {
            roomList += RoomInfo(RoomInfo.NONE, "未分房間")
        }
        _rooms.value = roomList
        _states.value = newStates
    }

    private suspend fun readState(device: HomeDevice, roomId: String): DeviceState {
        val onOff = safe { if (device.has(OnOff)) device.trait(OnOff).first() else null }
        val level = safe { if (device.has(LevelControl)) device.trait(LevelControl).first() else null }
        val thermostat = safe { if (device.has(Thermostat)) device.trait(Thermostat).first() else null }
        val fan = safe { if (device.has(FanControl)) device.trait(FanControl).first() else null }
        val rvcOp = safe { if (device.has(RvcOperationalState)) device.trait(RvcOperationalState).first() else null }
        val rvcRun = safe { if (device.has(RvcRunMode)) device.trait(RvcRunMode).first() else null }

        val name = device.name
        val kind = when {
            rvcOp != null || rvcRun != null -> DeviceKind.VACUUM
            thermostat != null -> DeviceKind.AC
            fan != null -> DeviceKind.FAN
            onOff != null -> if (looksLikePlug(name)) DeviceKind.PLUG else DeviceKind.LIGHT
            else -> DeviceKind.OTHER
        }

        val acMode = thermostat?.systemMode?.let { mapSystemMode(it) }
        val fanSpeed = fan?.fanMode?.let { mapFanMode(it) }
        val isOn: Boolean? = onOff?.onOff ?: when (kind) {
            DeviceKind.AC -> acMode?.let { it != AcMode.OFF }
            DeviceKind.FAN -> fanSpeed?.let { it != FanSpeed.OFF }
            else -> null
        }
        val setpoint = if (acMode == AcMode.HEAT) thermostat?.occupiedHeatingSetpoint
        else thermostat?.occupiedCoolingSetpoint

        return DeviceState(
            id = device.id.toString(),
            name = name,
            roomId = roomId,
            kind = kind,
            isOn = isOn,
            levelPercent = if (kind == DeviceKind.LIGHT || kind == DeviceKind.PLUG) {
                level?.currentLevel?.toInt()?.let { (it * 100 / 254).coerceIn(1, 100) }
                    ?: level?.let { 100 }
            } else null,
            acMode = acMode,
            currentTempC = thermostat?.localTemperature?.toInt()?.let { it / 100f },
            targetTempC = setpoint?.toInt()?.let { it / 100f },
            fanSpeed = fanSpeed,
            fanPercent = fan?.percentSetting?.toInt(),
            hasFanControl = fan != null,
            vacuumStatus = rvcOp?.let { vacuumStatusText(it.operationalState) },
            vacuumCanStart = rvcRun != null || rvcOp != null,
        )
    }

    // ───────────── 控制指令 ─────────────

    suspend fun setPower(id: String, on: Boolean): Boolean = command(id, { it.copy(isOn = on) }) { d, s ->
        val onOff = safe { if (d.has(OnOff)) d.trait(OnOff).first() else null }
        when {
            onOff != null -> if (on) onOff.on() else onOff.off()
            s.kind == DeviceKind.AC -> thermostatOf(d)?.update {
                setSystemMode(if (on) ThermostatTrait.SystemModeEnum.Cool else ThermostatTrait.SystemModeEnum.Off)
            } ?: unsupported()
            s.kind == DeviceKind.FAN -> fanOf(d)?.update {
                setFanMode(if (on) FanControlTrait.FanModeEnum.On else FanControlTrait.FanModeEnum.Off)
            } ?: unsupported()
            else -> unsupported()
        }
    }

    suspend fun setLevel(id: String, percent: Int): Boolean =
        command(id, { it.copy(levelPercent = percent, isOn = true) }) { d, _ ->
            val level = safe { if (d.has(LevelControl)) d.trait(LevelControl).first() else null } ?: unsupported()
            val raw = (percent.coerceIn(1, 100) * 254 / 100).coerceIn(1, 254)
            level.moveToLevelWithOnOff(
                level = raw.toUByte(),
                transitionTime = null,
                optionsMask = LevelControlTrait.OptionsBitmap(),
                optionsOverride = LevelControlTrait.OptionsBitmap(),
            )
        }

    suspend fun setAcMode(id: String, mode: AcMode): Boolean =
        command(id, { it.copy(acMode = mode, isOn = mode != AcMode.OFF) }) { d, _ ->
            val t = thermostatOf(d) ?: unsupported()
            // 冷氣如果是用 OnOff 關機的，換模式前先開機
            if (mode != AcMode.OFF) safe { if (d.has(OnOff)) d.trait(OnOff).first()?.on() else null }
            t.update { setSystemMode(toSystemMode(mode)) }
        }

    suspend fun setTargetTemp(id: String, tempC: Float): Boolean {
        val t = tempC.coerceIn(16f, 30f)
        return command(id, { it.copy(targetTempC = t) }) { d, s ->
            val th = thermostatOf(d) ?: unsupported()
            val value = (t * 100).roundToInt().toShort()
            if (s.acMode == AcMode.HEAT) th.update { setOccupiedHeatingSetpoint(value) }
            else th.update { setOccupiedCoolingSetpoint(value) }
        }
    }

    suspend fun setFanSpeed(id: String, speed: FanSpeed): Boolean =
        command(id, { it.copy(fanSpeed = speed) }) { d, _ ->
            val f = fanOf(d) ?: unsupported()
            f.update { setFanMode(toFanMode(speed)) }
        }

    suspend fun setFanPercent(id: String, percent: Int): Boolean =
        command(id, { it.copy(fanPercent = percent) }) { d, _ ->
            val f = fanOf(d) ?: unsupported()
            f.update { setPercentSetting(percent.coerceIn(0, 100).toUByte()) }
        }

    suspend fun vacuumStart(id: String): Boolean = command(id, { it.copy(vacuumStatus = "清掃中") }) { d, s ->
        val op = safe { if (d.has(RvcOperationalState)) d.trait(RvcOperationalState).first() else null }
        val runMode = safe { if (d.has(RvcRunMode)) d.trait(RvcRunMode).first() else null }
        // 暫停中 → 繼續；其他情況 → 切到「清掃」模式
        if (s.vacuumStatus == "已暫停" && op != null) {
            op.resume()
            return@command
        }
        val cleaningMode = runMode?.supportedModes?.firstOrNull { m ->
            m.modeTags.any { tag -> tag.value.toInt() == MODE_TAG_CLEANING }
        }
        when {
            runMode != null && cleaningMode != null -> runMode.changeToMode(cleaningMode.mode)
            op != null -> op.resume()
            else -> unsupported()
        }
    }

    suspend fun vacuumPause(id: String): Boolean = command(id, { it.copy(vacuumStatus = "已暫停") }) { d, _ ->
        val op = safe { if (d.has(RvcOperationalState)) d.trait(RvcOperationalState).first() else null }
            ?: unsupported()
        op.pause()
    }

    suspend fun vacuumDock(id: String): Boolean = command(id, { it.copy(vacuumStatus = "回充中") }) { d, _ ->
        val op = safe { if (d.has(RvcOperationalState)) d.trait(RvcOperationalState).first() else null }
            ?: unsupported()
        op.goHome()
    }

    // ───────────── 共用工具 ─────────────

    /**
     * 先把畫面改成預期狀態（按下去馬上有反應），再真的送指令。
     * 失敗就還原並顯示訊息；成功的話 2 秒後再讀一次設備的真實狀態。
     */
    private suspend fun command(
        id: String,
        optimistic: (DeviceState) -> DeviceState,
        action: suspend (HomeDevice, DeviceState) -> Unit,
    ): Boolean {
        val device = devices[id] ?: return false
        val before = _states.value[id] ?: return false
        _states.update { it + (id to optimistic(before)) }
        return try {
            action(device, before)
            scope.launch {
                delay(2000)
                val fresh = readState(device, before.roomId)
                _states.update { it + (id to fresh) }
            }
            true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            _states.update { it + (id to before) }
            val reason = if (e is UnsupportedOperationException) "這台設備不支援這個功能（Google 沒開放）"
            else e.message ?: e.javaClass.simpleName
            _messages.tryEmit("${before.name}：$reason")
            false
        }
    }

    private suspend fun thermostatOf(d: HomeDevice) =
        safe { if (d.has(Thermostat)) d.trait(Thermostat).first() else null }

    private suspend fun fanOf(d: HomeDevice) =
        safe { if (d.has(FanControl)) d.trait(FanControl).first() else null }

    private fun unsupported(): Nothing = throw UnsupportedOperationException()

    private suspend fun <R> safe(block: suspend () -> R?): R? = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null
    }

    private fun looksLikePlug(name: String): Boolean {
        val n = name.lowercase()
        return listOf("插座", "插頭", "plug", "socket", "outlet").any { it in n }
    }

    private fun mapSystemMode(m: ThermostatTrait.SystemModeEnum): AcMode = when (m) {
        ThermostatTrait.SystemModeEnum.Cool, ThermostatTrait.SystemModeEnum.Precooling -> AcMode.COOL
        ThermostatTrait.SystemModeEnum.Dry -> AcMode.DRY
        ThermostatTrait.SystemModeEnum.FanOnly -> AcMode.FAN
        ThermostatTrait.SystemModeEnum.Auto -> AcMode.AUTO
        ThermostatTrait.SystemModeEnum.Heat, ThermostatTrait.SystemModeEnum.EmergencyHeat -> AcMode.HEAT
        ThermostatTrait.SystemModeEnum.Off -> AcMode.OFF
        else -> AcMode.AUTO
    }

    private fun toSystemMode(m: AcMode): ThermostatTrait.SystemModeEnum = when (m) {
        AcMode.COOL -> ThermostatTrait.SystemModeEnum.Cool
        AcMode.DRY -> ThermostatTrait.SystemModeEnum.Dry
        AcMode.FAN -> ThermostatTrait.SystemModeEnum.FanOnly
        AcMode.AUTO -> ThermostatTrait.SystemModeEnum.Auto
        AcMode.HEAT -> ThermostatTrait.SystemModeEnum.Heat
        AcMode.OFF -> ThermostatTrait.SystemModeEnum.Off
    }

    private fun mapFanMode(m: FanControlTrait.FanModeEnum): FanSpeed = when (m) {
        FanControlTrait.FanModeEnum.Off -> FanSpeed.OFF
        FanControlTrait.FanModeEnum.Low -> FanSpeed.LOW
        FanControlTrait.FanModeEnum.Medium -> FanSpeed.MEDIUM
        FanControlTrait.FanModeEnum.High -> FanSpeed.HIGH
        else -> FanSpeed.AUTO
    }

    private fun toFanMode(s: FanSpeed): FanControlTrait.FanModeEnum = when (s) {
        FanSpeed.AUTO -> FanControlTrait.FanModeEnum.Auto
        FanSpeed.LOW -> FanControlTrait.FanModeEnum.Low
        FanSpeed.MEDIUM -> FanControlTrait.FanModeEnum.Medium
        FanSpeed.HIGH -> FanControlTrait.FanModeEnum.High
        FanSpeed.OFF -> FanControlTrait.FanModeEnum.Off
    }

    /** 掃地機狀態。Google 回傳的型別可能是數字或列舉，兩種都處理。 */
    private fun vacuumStatusText(raw: Any?): String {
        val s = raw?.toString()?.lowercase() ?: return "未知"
        return when {
            s == "0" || "stopped" in s -> "待機"
            s == "1" || "running" in s -> "清掃中"
            s == "2" || "paused" in s -> "已暫停"
            s == "3" || "error" in s -> "異常"
            s == "64" || "seekingcharger" in s -> "回充中"
            s == "65" || "charging" in s -> "充電中"
            s == "66" || "docked" in s -> "在充電座"
            else -> raw.toString()
        }
    }

    companion object {
        /** Matter 標準：RvcRunMode 的「Cleaning」模式標籤 = 0x4001 */
        private const val MODE_TAG_CLEANING = 0x4001
    }
}
