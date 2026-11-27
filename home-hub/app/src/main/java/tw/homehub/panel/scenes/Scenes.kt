package tw.homehub.panel.scenes

import tw.homehub.panel.home.AcMode
import tw.homehub.panel.home.DeviceKind
import tw.homehub.panel.home.DeviceState
import tw.homehub.panel.home.FanSpeed
import tw.homehub.panel.home.HomeRepository
import tw.homehub.panel.home.RoomInfo

/**
 * ───────── 一鍵情境：想改內容就改這個檔案 ─────────
 *
 * 每個情境是一串「步驟」，每個步驟 =
 *   哪些種類的設備（kinds）
 * + 哪些房間（rooms：房間名稱「包含」這些字就算，空的 = 所有房間）
 * + 要做什麼（action）
 *
 * 例：SceneStep(setOf(DeviceKind.LIGHT), listOf("客廳"), SceneAction.Power(true))
 *     = 名稱有「客廳」的房間，裡面所有的燈打開
 */
val DEFAULT_SCENES = listOf(
    Scene(
        name = "回家", emoji = "🏠",
        steps = listOf(
            SceneStep(setOf(DeviceKind.LIGHT), listOf("客廳", "玄關", "餐廳"), SceneAction.Power(true)),
            SceneStep(setOf(DeviceKind.AC), listOf("客廳"), SceneAction.Ac(AcMode.COOL, 26, FanSpeed.AUTO)),
            SceneStep(setOf(DeviceKind.FAN), emptyList(), SceneAction.Fan(FanSpeed.AUTO)),
            SceneStep(setOf(DeviceKind.VACUUM), emptyList(), SceneAction.VacuumDock),
        ),
    ),
    Scene(
        name = "睡覺", emoji = "🌙",
        steps = listOf(
            SceneStep(setOf(DeviceKind.LIGHT), emptyList(), SceneAction.Power(false)),
            SceneStep(setOf(DeviceKind.AC), listOf("客廳", "餐廳", "書房"), SceneAction.Power(false)),
            SceneStep(setOf(DeviceKind.AC), listOf("臥", "房間"), SceneAction.Ac(AcMode.COOL, 27, FanSpeed.LOW)),
            SceneStep(setOf(DeviceKind.FAN), emptyList(), SceneAction.Fan(FanSpeed.LOW)),
        ),
    ),
    Scene(
        name = "出門", emoji = "🚪",
        steps = listOf(
            // 插座預設不關（避免關到冰箱、路由器）；要關就把 DeviceKind.PLUG 加進來
            SceneStep(setOf(DeviceKind.LIGHT, DeviceKind.AC, DeviceKind.FAN), emptyList(), SceneAction.Power(false)),
            SceneStep(setOf(DeviceKind.VACUUM), emptyList(), SceneAction.VacuumStart),
        ),
    ),
)

data class Scene(val name: String, val emoji: String, val steps: List<SceneStep>)

data class SceneStep(
    val kinds: Set<DeviceKind>,
    val rooms: List<String>,
    val action: SceneAction,
)

sealed interface SceneAction {
    data class Power(val on: Boolean) : SceneAction
    data class Level(val percent: Int) : SceneAction
    data class Ac(val mode: AcMode, val tempC: Int, val fan: FanSpeed? = null) : SceneAction
    data class Fan(val speed: FanSpeed) : SceneAction
    data object VacuumStart : SceneAction
    data object VacuumDock : SceneAction
}

/** 執行情境，回傳「成功幾項 / 總共幾項」。 */
suspend fun runScene(scene: Scene, repo: HomeRepository): Pair<Int, Int> {
    val roomNames = repo.rooms.value.associate { it.id to it.name }
    var ok = 0
    var total = 0
    for (step in scene.steps) {
        val targets = repo.states.value.values.filter { d -> d.kind in step.kinds && matchesRoom(d, step, roomNames) }
        for (d in targets) {
            total++
            if (apply(step.action, d, repo)) ok++
        }
    }
    return ok to total
}

private fun matchesRoom(d: DeviceState, step: SceneStep, roomNames: Map<String, String>): Boolean {
    if (step.rooms.isEmpty()) return true
    if (d.roomId == RoomInfo.NONE) return false
    val name = roomNames[d.roomId] ?: return false
    return step.rooms.any { it in name }
}

private suspend fun apply(action: SceneAction, d: DeviceState, repo: HomeRepository): Boolean = when (action) {
    is SceneAction.Power -> repo.setPower(d.id, action.on)
    is SceneAction.Level -> repo.setLevel(d.id, action.percent)
    is SceneAction.Ac -> {
        var ok = repo.setAcMode(d.id, action.mode)
        ok = repo.setTargetTemp(d.id, action.tempC.toFloat()) && ok
        if (action.fan != null && d.hasFanControl) ok = repo.setFanSpeed(d.id, action.fan) && ok
        ok
    }
    is SceneAction.Fan -> {
        if (d.isOn == false) repo.setPower(d.id, true)
        repo.setFanSpeed(d.id, action.speed)
    }
    SceneAction.VacuumStart -> repo.vacuumStart(d.id)
    SceneAction.VacuumDock -> repo.vacuumDock(d.id)
}
