// テスト用の写真を作る：新しいスタンプ「11E」（丸い板・数字ごとに大きさがちがう 20〜31mm・上に数字・下に波の模様）版（macOS）
// スタンプの模様は、ver18/スタンプ_11E_サイズ別_20〜31mm.svg の彫る部分を 1.png〜12.png にしたもの（黒・背景は透明）
// 彫った所の見え方は仮定：色の板（くろ・ピンク・みずいろ）では白っぽく、しろの板では黒っぽく見える
// 使い方: swift make_table_11e.swift <カード画像のフォルダ> <出力.jpg> <たね(数)> <色 black|white|pink|cyan> <模様のフォルダ> [hard]
// カード画像は <id>.jpg（印刷データから切り出したもの。大きいほどよい）
import AppKit

let a = CommandLine.arguments
let cardDir = a[1], outPath = a[2]
var seed = UInt64(a[3])!
let colorName = a[4], maskDir = a[5], hard = a.count > 6 && a[6] == "hard"
func rnd() -> Double { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return Double(seed >> 11) / Double(1 << 53) }
func R(_ lo: Double, _ hi: Double) -> Double { lo + rnd() * (hi - lo) }

let ids = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,40,41,42,44,45,46,47,48,49]
var pool = ids; for i in stride(from: pool.count - 1, to: 0, by: -1) { let j = Int(rnd() * Double(i + 1)); pool.swapAt(i, j) }
let chosen = Array(pool.prefix(12))
var months = Array(1...12); for i in stride(from: 11, to: 0, by: -1) { let j = Int(rnd() * Double(i + 1)); months.swapAt(i, j) }

let W = 4032.0, H = 3024.0
let stampColor: NSColor = ["black": NSColor(srgbRed: 0.12, green: 0.12, blue: 0.13, alpha: 1),
                           "white": NSColor(srgbRed: 0.96, green: 0.96, blue: 0.95, alpha: 1),
                           "pink": NSColor(srgbRed: 0.91, green: 0.42, blue: 0.62, alpha: 1),
                           "cyan": NSColor(srgbRed: 0.25, green: 0.68, blue: 0.82, alpha: 1)][colorName]!
let engraveColor: NSColor = colorName == "white" ? NSColor(white: 0.18, alpha: 1) : NSColor(white: 0.95, alpha: 1)

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W), pixelsHigh: Int(H), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
let gctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = gctx
let ctx = gctx.cgContext
// 上を y=0 にする（画像と同じ向き）
ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)

// 机（明るい木目）
NSColor(srgbRed: 0.89, green: 0.80, blue: 0.64, alpha: 1).setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
for _ in 0..<260 {
  let y = R(0, H), h = R(2, 14), a = R(0.02, 0.07)
  NSColor(srgbRed: 0.6, green: 0.45, blue: 0.28, alpha: a).setFill()
  let p = NSBezierPath(); p.move(to: NSPoint(x: 0, y: y))
  p.curve(to: NSPoint(x: W, y: y + R(-40, 40)), controlPoint1: NSPoint(x: W * 0.3, y: y + R(-30, 30)), controlPoint2: NSPoint(x: W * 0.7, y: y + R(-30, 30)))
  p.line(to: NSPoint(x: W, y: y + h)); p.line(to: NSPoint(x: 0, y: y + h)); p.close(); p.fill()
}

func shadow(_ blur: Double, _ alpha: Double) { ctx.setShadow(offset: CGSize(width: blur * 0.3, height: blur * 0.4), blur: blur, color: NSColor(white: 0, alpha: alpha).cgColor) }

let cols = 6, side = W / Double(cols) * 0.78
var truth: [String] = []
for (i, id) in chosen.enumerated() {
  let col = i % cols, row = i / cols
  let cx = (Double(col) + 0.5) * W / Double(cols) + R(-0.05, 0.05) * side
  let cy = H / 2 + (Double(row) - 0.5) * side * 1.22 + R(-0.05, 0.05) * side
  let ang = R(hard ? -14 : -6, hard ? 14 : 6) * .pi / 180
  guard let img = NSImage(contentsOfFile: "\(cardDir)/\(id).jpg") else { continue }
  ctx.saveGState(); ctx.translateBy(x: cx, y: cy); ctx.rotate(by: ang)
  // カード（白いふち・角丸）
  shadow(10, 0.28)
  let rect = NSRect(x: -side / 2, y: -side / 2, width: side, height: side)
  let clip = NSBezierPath(roundedRect: rect, xRadius: side * 0.03, yRadius: side * 0.03)
  NSColor.white.setFill(); clip.fill()
  ctx.setShadow(offset: .zero, blur: 0, color: nil)
  clip.addClip()
  ctx.saveGState(); ctx.translateBy(x: 0, y: side / 2); ctx.scaleBy(x: 1, y: -1)   // 画像は上下を戻して描く
  img.draw(in: NSRect(x: -side / 2, y: 0, width: side, height: side))
  ctx.restoreGState()
  ctx.restoreGState()

  // 月のスタンプ（新しい 11E：丸い板。直径は 1が20mm〜12が31mm、カードは65mm・色わく版）
  let n = months[i], k = 1.0 + 0.05 * Double(n - 1)
  let d = side * 20.0 * k / 65.0, r = d / 2
  let sx = cx + R(-0.12, 0.12) * side, sy = cy + R(-0.12, 0.12) * side
  ctx.saveGState(); ctx.translateBy(x: sx, y: sy)
  shadow(6, 0.30)
  stampColor.setFill(); NSBezierPath(ovalIn: NSRect(x: -r, y: -r, width: d, height: d)).fill()
  ctx.setShadow(offset: .zero, blur: 0, color: nil)
  // 板のふち（少し暗く）
  stampColor.blended(withFraction: 0.18, of: .black)!.setStroke(); let edge = NSBezierPath(ovalIn: NSRect(x: -r, y: -r, width: d, height: d)); edge.lineWidth = d * 0.012; edge.stroke()
  // 彫った模様（数字はプレイヤーの席＝写真の下から読める向き）
  ctx.rotate(by: R(-15, 15) * .pi / 180)
  if let m = NSImage(contentsOfFile: "\(maskDir)/\(n).png"), let cg = m.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    ctx.saveGState(); ctx.scaleBy(x: 1, y: -1)
    let rr = CGRect(x: -r, y: -r, width: d, height: d)
    ctx.beginTransparencyLayer(auxiliaryInfo: nil)
    ctx.draw(cg, in: rr)
    ctx.setBlendMode(.sourceIn); ctx.setFillColor(engraveColor.cgColor); ctx.fill(rr)
    ctx.endTransparencyLayer()
    ctx.restoreGState()
  }
  ctx.restoreGState()
  truth.append("\(months[i])\t\(id)\t\(Int(sx))\t\(Int(sy))")
}

// コイン（プラスチックの丸いコマ）。机の上と、カードに少しかかる所に
let coinColors = [NSColor(srgbRed: 0.98, green: 0.80, blue: 0.10, alpha: 1), NSColor(srgbRed: 0.10, green: 0.55, blue: 0.90, alpha: 1),
                  NSColor(srgbRed: 0.90, green: 0.20, blue: 0.20, alpha: 1), NSColor(srgbRed: 0.15, green: 0.65, blue: 0.35, alpha: 1)]
let coinR = side * 0.11
var coins: [(Double, Double)] = [(W * R(0.08, 0.3), H * R(0.08, 0.2)), (W * R(0.6, 0.9), H * R(0.08, 0.2)), (W * R(0.3, 0.7), H * R(0.82, 0.93))]
coins.append((W / Double(cols) * 2 + side * 0.42, H / 2 - side * 0.61 + side * 0.4))   // カードの角にかかる
if hard { coins.append((W / Double(cols) * 4.5 + side * 0.3, H / 2 + side * 0.61 - side * 0.35)) }
for (k, (x, y)) in coins.enumerated() {
  let c = coinColors[k % coinColors.count]
  shadow(8, 0.3)
  c.blended(withFraction: 0.25, of: .black)!.setFill(); NSBezierPath(ovalIn: NSRect(x: x - coinR, y: y - coinR + coinR * 0.12, width: 2 * coinR, height: 2 * coinR)).fill()
  ctx.setShadow(offset: .zero, blur: 0, color: nil)
  c.setFill(); NSBezierPath(ovalIn: NSRect(x: x - coinR, y: y - coinR, width: 2 * coinR, height: 2 * coinR)).fill()
  c.blended(withFraction: 0.15, of: .black)!.setStroke(); let ring = NSBezierPath(ovalIn: NSRect(x: x - coinR * 0.72, y: y - coinR * 0.72, width: coinR * 1.44, height: coinR * 1.44)); ring.lineWidth = coinR * 0.06; ring.stroke()
  NSColor(white: 1, alpha: 0.35).setFill(); NSBezierPath(ovalIn: NSRect(x: x - coinR * 0.55, y: y - coinR * 0.75, width: coinR * 0.6, height: coinR * 0.3)).fill()
}

// 照明（明るさのむら・色かぶり）
let grad = NSGradient(starting: NSColor(white: 1, alpha: hard ? 0.10 : 0.06), ending: NSColor(white: 0, alpha: hard ? 0.22 : 0.10))!
grad.draw(in: NSRect(x: 0, y: 0, width: W, height: H), angle: R(20, 70))
if hard { NSColor(srgbRed: 0.2, green: 0.35, blue: 0.8, alpha: 0.06).setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill(using: .sourceOver) }
NSGraphicsContext.restoreGraphicsState()

// ノイズを少し
let p = rep.bitmapData!, n = Int(W) * Int(H)
for i in 0..<n { let d = Int(R(-6, 6)); for c in 0..<3 { let v = Int(p[i * 4 + c]) + d; p[i * 4 + c] = UInt8(max(0, min(255, v))) } }
try! rep.representation(using: .jpeg, properties: [.compressionFactor: 0.9])!.write(to: URL(fileURLWithPath: outPath))
try! ("月\tカードID\tスタンプx\tスタンプy\n" + truth.sorted { Int($0.split(separator: "\t")[0])! < Int($1.split(separator: "\t")[0])! }.joined(separator: "\n") + "\n")
  .write(toFile: outPath.replacingOccurrences(of: ".jpg", with: "_正解.txt"), atomically: true, encoding: .utf8)
print("ok", outPath)
