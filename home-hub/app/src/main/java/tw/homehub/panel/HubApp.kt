package tw.homehub.panel

import android.app.Application
import tw.homehub.panel.home.HomeRepository

class HubApp : Application() {
    lateinit var repository: HomeRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = HomeRepository(this)
    }
}
