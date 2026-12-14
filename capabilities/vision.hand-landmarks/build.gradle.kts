plugins { id("com.android.library") }

val handModel = configurations.create("handModel") {
    isCanBeConsumed = false
    isTransitive = false
}

abstract class PrepareHandModelAssets : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val model: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val outputDirectory: DirectoryProperty

    @TaskAction
    fun prepare() {
        val destination = outputDirectory.file("hand_landmarker.task").get().asFile
        destination.parentFile.mkdirs()
        model.singleFile.copyTo(destination, overwrite = true)
    }
}

android {
    namespace = "com.example.tvboxhost.capabilities.hand"
    compileSdk { version = release(37) }
    defaultConfig { minSdk = 24 }
    androidResources.noCompress += "task"
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    api(project(":capabilities:core"))
    implementation(project(":capabilities:vision-core"))
    api(libs.androidx.appcompat)
    val cameraXVersion = "1.5.1"
    implementation("androidx.camera:camera-camera2:$cameraXVersion")
    implementation("androidx.camera:camera-lifecycle:$cameraXVersion")
    implementation("androidx.camera:camera-view:$cameraXVersion")
    implementation("com.google.mediapipe:tasks-vision:0.10.32")
    testImplementation(libs.junit)
    add(handModel.name, "com.google.mediapipe.models:hand_landmarker:1@task")
}

androidComponents.onVariants { variant ->
    val variantName = variant.name.replaceFirstChar { it.uppercaseChar() }
    val prepareModel = tasks.register<PrepareHandModelAssets>("prepare${variantName}HandModelAssets") {
        model.from(handModel)
    }
    variant.sources.assets?.addGeneratedSourceDirectory(prepareModel, PrepareHandModelAssets::outputDirectory)
}
