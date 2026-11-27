package tw.homehub.panel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import tw.homehub.panel.home.AcMode
import tw.homehub.panel.home.FanSpeed
import tw.homehub.panel.home.RoomInfo
import tw.homehub.panel.scenes.Scene
import tw.homehub.panel.scenes.runScene

enum class AuthState { CHECKING, NEEDED, GRANTED }

class HubViewModel(app: Application) : AndroidViewModel(app) {
    val repo = (app as HubApp).repository

    val rooms = repo.rooms
    val devices = repo.states

    private val _auth = MutableStateFlow(AuthState.CHECKING)
    val auth = _auth.asStateFlow()

    private val _selectedRoom = MutableStateFlow(RoomInfo.ALL)
    val selectedRoom = _selectedRoom.asStateFlow()

    private val _loading = MutableStateFlow(false)
    val loading = _loading.asStateFlow()

    private val _runningScene = MutableStateFlow<String?>(null)
    val runningScene = _runningScene.asStateFlow()

    private val _messages = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val messages = _messages.asSharedFlow()

    private var pollJob: Job? = null

    init {
        viewModelScope.launch { repo.messages.collect { _messages.emit(it) } }
    }

    fun checkAuth() = viewModelScope.launch {
        val ok = runCatching { repo.hasPermission() }.getOrDefault(false)
        _auth.value = if (ok) AuthState.GRANTED else AuthState.NEEDED
        if (ok) refresh()
    }

    fun requestAuth(force: Boolean = false) = viewModelScope.launch {
        val ok = runCatching { repo.requestPermission(force) }.getOrElse {
            _messages.emit("授權失敗：${it.message}")
            false
        }
        if (ok) {
            _auth.value = AuthState.GRANTED
            refresh()
        } else if (!force) {
            _auth.value = AuthState.NEEDED
        }
    }

    fun refresh() = viewModelScope.launch {
        _loading.value = true
        runCatching { repo.refresh() }.onFailure { _messages.emit("讀取設備失敗：${it.message}") }
        _loading.value = false
    }

    fun refreshIfGranted() {
        if (_auth.value == AuthState.GRANTED) refresh()
    }

    /** 畫面開著時每 20 秒同步一次（手機或語音改了設備，平板也會跟著變）。 */
    fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(20_000)
                if (_auth.value == AuthState.GRANTED) runCatching { repo.refresh() }
            }
        }
    }

    fun stopPolling() {
        pollJob?.cancel()
    }

    fun selectRoom(id: String) {
        _selectedRoom.value = id
    }

    fun runSceneNow(scene: Scene) = viewModelScope.launch {
        if (_runningScene.value != null) return@launch
        _runningScene.value = scene.name
        val (ok, total) = runScene(scene, repo)
        _runningScene.value = null
        _messages.emit(
            when {
                total == 0 -> "${scene.emoji} ${scene.name}：沒有符合的設備（可在 Scenes.kt 調整）"
                ok == total -> "${scene.emoji} ${scene.name}：完成 $total 項"
                else -> "${scene.emoji} ${scene.name}：完成 $ok / $total 項"
            }
        )
    }

    // 介面按鈕用的捷徑
    fun power(id: String, on: Boolean) = viewModelScope.launch { repo.setPower(id, on) }
    fun level(id: String, percent: Int) = viewModelScope.launch { repo.setLevel(id, percent) }
    fun acMode(id: String, mode: AcMode) = viewModelScope.launch { repo.setAcMode(id, mode) }
    fun temp(id: String, tempC: Float) = viewModelScope.launch { repo.setTargetTemp(id, tempC) }
    fun fanSpeed(id: String, speed: FanSpeed) = viewModelScope.launch { repo.setFanSpeed(id, speed) }
    fun fanPercent(id: String, p: Int) = viewModelScope.launch { repo.setFanPercent(id, p) }
    fun vacuumStart(id: String) = viewModelScope.launch { repo.vacuumStart(id) }
    fun vacuumPause(id: String) = viewModelScope.launch { repo.vacuumPause(id) }
    fun vacuumDock(id: String) = viewModelScope.launch { repo.vacuumDock(id) }
}
