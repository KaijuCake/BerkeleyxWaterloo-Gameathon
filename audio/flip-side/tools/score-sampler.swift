import AVFoundation
import Foundation

// Render the written performance offline with the General MIDI instruments on macOS.
struct Part: Decodable {
    let program: UInt8
    let pan: Float
    let gain: Float
}
struct Note: Decodable {
    let part: Int
    let pitch: UInt8
    let velocity: UInt8
    let at: Double
    let length: Double
}
struct Score: Decodable {
    let frames: Int
    let parts: [Part]
    let notes: [Note]
}
struct Event {
    let frame: Int
    let note: Note
    let attack: Bool
}

@main struct ScoreSampler {
    static func main() throws {
        let args = CommandLine.arguments
        guard args.count == 3 else { throw CocoaError(.fileReadInvalidFileName) }
        let score = try JSONDecoder().decode(Score.self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
        let engine = AVAudioEngine()
        let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
        let bank = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
        var samplers: [AVAudioUnitSampler] = []
        for part in score.parts {
            let sampler = AVAudioUnitSampler()
            let channel = AVAudioMixerNode()
            engine.attach(sampler)
            engine.attach(channel)
            engine.connect(sampler, to: channel, format: format)
            engine.connect(channel, to: engine.mainMixerNode, format: format)
            try sampler.loadSoundBankInstrument(at: bank, program: part.program, bankMSB: UInt8(kAUSampler_DefaultMelodicBankMSB), bankLSB: 0)
            channel.pan = part.pan
            channel.outputVolume = part.gain
            samplers.append(sampler)
        }
        var events: [Event] = []
        // Pre-roll a full phrase and continue beyond the repeat for a seamless tail.
        let total = score.frames * 2 + 9600
        for cycle in 0..<3 {
            for note in score.notes {
                let start = cycle * score.frames + Int((note.at * 48000).rounded())
                let end = start + Int((note.length * 48000).rounded())
                if start < total { events.append(Event(frame: start, note: note, attack: true)) }
                if end < total { events.append(Event(frame: end, note: note, attack: false)) }
            }
        }
        events.sort { a, b in a.frame == b.frame ? (!a.attack && b.attack) : a.frame < b.frame }
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 2048)
        let file = try AVAudioFile(forWriting: URL(fileURLWithPath: args[2]), settings: format.settings)
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 2048)!
        try engine.start()
        var eventIndex = 0
        while engine.manualRenderingSampleTime < total {
            let frame = Int(engine.manualRenderingSampleTime)
            while eventIndex < events.count && events[eventIndex].frame <= frame {
                let event = events[eventIndex]
                let sampler = samplers[event.note.part]
                if event.attack { sampler.startNote(event.note.pitch, withVelocity: event.note.velocity, onChannel: 0) }
                else { sampler.stopNote(event.note.pitch, onChannel: 0) }
                eventIndex += 1
            }
            let next = eventIndex < events.count ? events[eventIndex].frame : total
            let count = AVAudioFrameCount(min(2048, next - frame))
            switch try engine.renderOffline(count, to: buffer) {
            case .success: try file.write(from: buffer)
            case .cannotDoInCurrentContext: continue
            default: throw CocoaError(.fileWriteUnknown)
            }
        }
        engine.stop()
    }
}
