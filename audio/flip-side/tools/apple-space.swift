import AVFoundation
import Foundation

// Render Apple's native EQ and reverb Audio Units without starting a speaker output.
@main struct RenderSpace {
    static func main() throws {
        let args = CommandLine.arguments
        guard args.count == 4 else {
            throw CocoaError(.fileReadInvalidFileName)
        }
        let input = try AVAudioFile(forReading: URL(fileURLWithPath: args[1]))
        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        let eq = AVAudioUnitEQ(numberOfBands: 2)
        let reverb = AVAudioUnitReverb()
        let creature = args[3] == "creature"
        eq.bands[0].filterType = .highPass
        eq.bands[0].frequency = creature ? 86 : 95
        eq.bands[0].bypass = false
        eq.bands[1].filterType = .parametric
        eq.bands[1].frequency = creature ? 690 : 2600
        eq.bands[1].bandwidth = 0.8
        eq.bands[1].gain = creature ? -2.5 : 2.0
        eq.bands[1].bypass = false
        reverb.loadFactoryPreset(creature ? .largeChamber : .mediumHall)
        reverb.wetDryMix = creature ? 16 : 8
        for node in [player, eq, reverb] as [AVAudioNode] { engine.attach(node) }
        let format = input.processingFormat
        engine.connect(player, to: eq, format: format)
        engine.connect(eq, to: reverb, format: format)
        engine.connect(reverb, to: engine.mainMixerNode, format: format)
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
        let output = try AVAudioFile(
            forWriting: URL(fileURLWithPath: args[2]),
            settings: engine.manualRenderingFormat.settings
        )
        guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096) else {
            throw CocoaError(.fileWriteUnknown)
        }
        player.scheduleFile(input, at: nil)
        try engine.start()
        player.play()
        while engine.manualRenderingSampleTime < input.length {
            let frames = AVAudioFrameCount(min(4096, input.length - engine.manualRenderingSampleTime))
            switch try engine.renderOffline(frames, to: buffer) {
            case .success: try output.write(from: buffer)
            case .cannotDoInCurrentContext: continue
            default: throw CocoaError(.fileWriteUnknown)
            }
        }
        player.stop()
        engine.stop()
    }
}
