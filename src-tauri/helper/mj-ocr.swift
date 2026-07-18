// 妙截 OCR/二维码 helper:读取 PNG,先测二维码,再做中英文字识别。
// 输出:检测到二维码时首行为 "QR\t<payload>";其后为按行文本。
import AppKit
import Vision

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("usage: mj-ocr <image.png>\n".data(using: .utf8)!)
    exit(2)
}
let path = CommandLine.arguments[1]
guard let img = NSImage(contentsOfFile: path),
      let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil)
else {
    FileHandle.standardError.write("cannot load image\n".data(using: .utf8)!)
    exit(1)
}

let handler = VNImageRequestHandler(cgImage: cg, options: [:])

let barcode = VNDetectBarcodesRequest()
barcode.symbologies = [.qr]

let text = VNRecognizeTextRequest()
text.recognitionLevel = .accurate
text.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
text.usesLanguageCorrection = true

do {
    try handler.perform([barcode, text])
} catch {
    FileHandle.standardError.write("vision error: \(error)\n".data(using: .utf8)!)
    exit(1)
}

var lines: [String] = []
for obs in barcode.results ?? [] {
    if let payload = obs.payloadStringValue {
        lines.append("QR\t\(payload)")
    }
}
for obs in text.results ?? [] {
    if let s = obs.topCandidates(1).first?.string {
        lines.append(s)
    }
}
print(lines.joined(separator: "\n"))
