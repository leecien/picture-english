plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    // ⚠️ 這個 applicationId 要跟 Google Home 開發者後台填的「套件名稱」一模一樣
    namespace = "tw.homehub.panel"
    compileSdk = 36

    defaultConfig {
        applicationId = "tw.homehub.panel"
        minSdk = 29          // Google Home APIs 需要 Android 10 以上
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    // 固定簽名：每次編出來的 APK 指紋（SHA-1）都一樣
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlin {
        compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
    }
    buildFeatures { compose = true }
}

dependencies {
    // Google Home APIs。「+」= 自動抓最新版；編譯成功後，建議把 Android Studio 顯示的版本號固定寫進來。
    implementation("com.google.android.gms:play-services-home:+")
    implementation("com.google.android.gms:play-services-home-types:+")

    implementation(platform("androidx.compose:compose-bom:2025.06.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")

    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
}
