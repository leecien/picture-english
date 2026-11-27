package tw.homehub.panel.home

/** App 自己用的設備分類（跟 Google 的設備類型無關，方便畫介面）。 */
enum class DeviceKind(val emoji: String, val label: String) {
    LIGHT("💡", "燈"),
    PLUG("🔌", "插座"),
    AC("❄️", "冷氣"),
    FAN("🌀", "風扇／清淨機"),
    VACUUM("🤖", "掃地機"),
    OTHER("📦", "其他"),
}

enum class AcMode(val label: String) {
    COOL("冷氣"), DRY("除濕"), FAN("送風"), AUTO("自動"), HEAT("暖氣"), OFF("關")
}

enum class FanSpeed(val label: String) {
    AUTO("自動"), LOW("低"), MEDIUM("中"), HIGH("高"), OFF("關")
}

data class RoomInfo(val id: String, val name: String) {
    companion object {
        const val ALL = "__all__"
        const val NONE = "__none__"
    }
}

/** 一台設備目前的狀態。欄位是 null 代表「這台設備不支援 / Google 沒開放」。 */
data class DeviceState(
    val id: String,
    val name: String,
    val roomId: String,
    val kind: DeviceKind,
    val isOn: Boolean? = null,
    /** 亮度 0–100；null = 不能調亮度 */
    val levelPercent: Int? = null,
    // 冷氣
    val acMode: AcMode? = null,
    val currentTempC: Float? = null,
    val targetTempC: Float? = null,
    // 風速（冷氣、風扇、清淨機共用）
    val fanSpeed: FanSpeed? = null,
    val fanPercent: Int? = null,
    val hasFanControl: Boolean = false,
    // 掃地機
    val vacuumStatus: String? = null,
    val vacuumCanStart: Boolean = false,
)
