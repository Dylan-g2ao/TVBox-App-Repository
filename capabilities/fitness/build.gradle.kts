plugins { id("com.android.library") }

android {
    namespace = "com.example.tvboxhost.capabilities.fitness"
    compileSdk { version = release(37) }
    defaultConfig { minSdk = 24 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    api(project(":capabilities:core"))
    implementation("com.google.mlkit:pose-detection:18.0.0-beta5")
}
