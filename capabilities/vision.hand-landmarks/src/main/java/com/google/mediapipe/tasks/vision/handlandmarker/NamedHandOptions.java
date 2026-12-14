package com.google.mediapipe.tasks.vision.handlandmarker;

import com.google.mediapipe.calculator.proto.InferenceCalculatorProto.InferenceCalculatorOptions.Delegate.Nnapi;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.proto.CalculatorOptionsProto.CalculatorOptions;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.core.ErrorListener;
import com.google.mediapipe.tasks.core.OutputHandler;
import com.google.mediapipe.tasks.core.proto.AccelerationProto.Acceleration;
import com.google.mediapipe.tasks.core.proto.BaseOptionsProto;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker.HandLandmarkerOptions;
import com.google.mediapipe.tasks.vision.handlandmarker.proto.HandLandmarkerGraphOptionsProto.HandLandmarkerGraphOptions;
import java.util.Optional;

/**
 * MediaPipe 0.10.32 exposes NNAPI in its graph proto but not its Java task builder.
 * This adapter shares the package because the abstract option getters are package-private.
 */
public final class NamedHandOptions extends HandLandmarkerOptions {
    private static final String ADLA = "nnapi-adla_all";
    private final HandLandmarkerOptions options;

    private NamedHandOptions(HandLandmarkerOptions options) {
        this.options = options;
    }

    public static HandLandmarkerOptions forAdla(HandLandmarkerOptions options) {
        return new NamedHandOptions(options);
    }

    @Override BaseOptions baseOptions() { return options.baseOptions(); }
    @Override RunningMode runningMode() { return options.runningMode(); }
    @Override Optional<Integer> numHands() { return options.numHands(); }
    @Override Optional<Float> minHandDetectionConfidence() { return options.minHandDetectionConfidence(); }
    @Override Optional<Float> minHandPresenceConfidence() { return options.minHandPresenceConfidence(); }
    @Override Optional<Float> minTrackingConfidence() { return options.minTrackingConfidence(); }
    @Override Optional<OutputHandler.ResultListener<HandLandmarkerResult, MPImage>> resultListener() {
        return options.resultListener();
    }
    @Override Optional<ErrorListener> errorListener() { return options.errorListener(); }

    @Override
    protected BaseOptionsProto.BaseOptions convertBaseOptionsToProto(BaseOptions base) {
        return super.convertBaseOptionsToProto(base).toBuilder()
                .setAcceleration(Acceleration.newBuilder()
                        .setNnapi(Nnapi.newBuilder().setAcceleratorName(ADLA)))
                .build();
    }

    @Override
    public CalculatorOptions convertToCalculatorOptionsProto() {
        CalculatorOptions graph = super.convertToCalculatorOptionsProto();
        // Check the actual serialized request. Hardware operator coverage is driver-dependent.
        String name = graph.getExtension(HandLandmarkerGraphOptions.ext).getBaseOptions()
                .getAcceleration().getNnapi().getAcceleratorName();
        if (!ADLA.equals(name)) {
            throw new IllegalStateException("MediaPipe did not select the requested ADLA delegate");
        }
        return graph;
    }
}
