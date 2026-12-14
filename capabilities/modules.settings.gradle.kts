val capabilityRoot = settingsDir.resolve("../capabilities").canonicalFile

include(":capabilities:core", ":capabilities:hand", ":capabilities:media", ":capabilities:platform")
include(":capabilities:fitness", ":capabilities:vision-core")
project(":capabilities:vision-core").projectDir = capabilityRoot.resolve("vision.core")
project(":capabilities:fitness").projectDir = capabilityRoot.resolve("fitness")
project(":capabilities").projectDir = capabilityRoot
project(":capabilities:core").projectDir = capabilityRoot.resolve("core")
project(":capabilities:hand").projectDir = capabilityRoot.resolve("vision.hand-landmarks")
project(":capabilities:media").projectDir = capabilityRoot.resolve("media")
project(":capabilities:platform").projectDir = capabilityRoot.resolve("platform")

dependencyResolutionManagement.repositories {
    exclusiveContent {
        forRepository {
            ivy {
                name = "MediaPipeHandModel"
                url = uri("https://storage.googleapis.com/mediapipe-models/hand_landmarker")
                patternLayout { artifact("[module]/float16/[revision]/[artifact].[ext]") }
                metadataSources { artifact() }
            }
        }
        filter { includeModule("com.google.mediapipe.models", "hand_landmarker") }
    }
}
