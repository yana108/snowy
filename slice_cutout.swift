import Foundation
import Vision
import CoreImage
import AppKit

// Studio-grade VFX fur cutout tool:
// - Preserves Vision neural hair/fur strand detail without destructive erosion or blur halos
// - Trapped-background dark-gap suppression + pure-white studio fringe kill
// - 12-pass inward-to-outward foreground color bleeding into semi-transparent fur wisps
//
// Usage: slice_cutout <input> <cols> <rows> <out_dir> <names_comma_sep> [--tight] [--largest-only] [--soft] [--real-photo] [--studio] [--upscale2x] [--square-bust]
guard CommandLine.arguments.count >= 6 else {
    fputs("Usage: slice_cutout <input> <cols> <rows> <out_dir> <names_comma_sep> [--tight] [--largest-only] [--soft] [--real-photo] [--studio] [--upscale2x] [--square-bust]\n", stderr)
    exit(1)
}
let inURL = URL(fileURLWithPath: CommandLine.arguments[1])
let cols = Int(CommandLine.arguments[2])!
let rows = Int(CommandLine.arguments[3])!
let outDir = URL(fileURLWithPath: CommandLine.arguments[4])
let names = CommandLine.arguments[5].split(separator: ",").map(String.init)
let tightCrop = CommandLine.arguments.contains("--tight")
let largestOnly = CommandLine.arguments.contains("--largest-only")
let softFur = CommandLine.arguments.contains("--soft")
let realPhoto = CommandLine.arguments.contains("--real-photo")
let studioMode = CommandLine.arguments.contains("--studio") || (!realPhoto && softFur)
let stripSticker = CommandLine.arguments.contains("--strip-sticker")
let upscale2x = CommandLine.arguments.contains("--upscale2x")
let squareBust = CommandLine.arguments.contains("--square-bust")

guard let nsImg = NSImage(contentsOf: inURL),
      let cgFull = nsImg.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("Failed to load input image\n", stderr)
    exit(1)
}

let cw = cgFull.width / cols
let ch = cgFull.height / rows
let ciCtx = CIContext(options: [.useSoftwareRenderer: false])

func rgbaBytes(from cg: CGImage) -> [UInt8] {
    let w = cg.width, h = cg.height
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    let bmp = CGContext(
        data: &buf, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    bmp.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    return buf
}

func lanczosResize(_ cg: CGImage, scale: CGFloat) -> CGImage {
    let ci = CIImage(cgImage: cg)
    if let f = CIFilter(name: "CILanczosScaleTransform") {
        f.setValue(ci, forKey: kCIInputImageKey)
        f.setValue(scale, forKey: kCIInputScaleKey)
        f.setValue(1.0, forKey: kCIInputAspectRatioKey)
        if let out = f.outputImage, let res = ciCtx.createCGImage(out, from: out.extent) {
            return res
        }
    }
    return cg
}

// Deterministic micro-hash for subtle organic fur-wisp feathering (prevents plastic cookie-cutter curves)
@inline(__always)
func furNoise(_ x: Int, _ y: Int) -> Float {
    var n = (x &* 374761393) &+ (y &* 668265263)
    n = (n ^ (n >> 13)) &* 1274126177
    let v = Float((n ^ (n >> 16)) & 0xFFFF) / 65535.0
    return v - 0.5
}

func makeSoftDecontaminatedPNG(srcCG: CGImage, maskCI: CIImage, tight: Bool, extraSoft: Bool) -> CGImage? {
    let w = srcCG.width, h = srcCG.height
    let extent = CGRect(x: 0, y: 0, width: w, height: h)

    // Scale continuous neural float mask cleanly to srcCG dimensions WITHOUT destructive box erosion or heavy blur!
    let sx = CGFloat(w) / maskCI.extent.width
    let sy = CGFloat(h) / maskCI.extent.height
    var refinedMask = maskCI.transformed(by: CGAffineTransform(scaleX: sx, y: sy))

    // Sub-pixel 0.45px anti-alias feather ONLY to remove 1px staircase steps while keeping every individual fur wisp crisp
    if let blur = CIFilter(name: "CIGaussianBlur") {
        blur.setValue(refinedMask, forKey: kCIInputImageKey)
        blur.setValue(0.45, forKey: kCIInputRadiusKey)
        if let out = blur.outputImage { refinedMask = out.cropped(to: extent) }
    }

    guard let maskCG = ciCtx.createCGImage(refinedMask, from: extent) else { return nil }

    let srcPx = rgbaBytes(from: srcCG)
    let maskPx = rgbaBytes(from: maskCG)

    // Pass 1: Strand-preserving smooth alpha matte + studio white-fringe kill
    var alphas = [UInt8](repeating: 0, count: w * h)
    let lo: Float = realPhoto ? 0.24 : 0.28
    let hi: Float = realPhoto ? 0.90 : 0.92

    for idx in 0..<(w * h) {
        let p = idx * 4
        var m = Float(maskPx[p]) / 255.0

        // On pure #FFFFFF studio sprites, kill outer near-white fringe haze cleanly!
        if studioMode && !realPhoto && m < 0.90 && m > 0.01 {
            let r = Float(srcPx[p])
            let g = Float(srcPx[p + 1])
            let b = Float(srcPx[p + 2])
            let maxC = max(r, max(g, b))
            let minC = min(r, min(g, b))
            let sat = maxC > 1.0 ? (maxC - minC) / maxC : 0.0
            if minC > 238.0 || (minC > 224.0 && sat < 0.075 && m < 0.78) {
                let whiteness = min(1.0, max(0.0, (minC - 224.0) / 22.0))
                m *= max(0.0, 1.0 - whiteness * 0.94 * (1.0 - m * 0.55))
            }
        }

        let t = max(0.0, min(1.0, (m - lo) / (hi - lo)))
        let smooth = t * t * (3.0 - 2.0 * t)
        alphas[idx] = UInt8(max(0, min(255, Int(smooth * 255.0))))
    }

    // Pass 1a (--strip-sticker): Peel baked pure-white iPhone sticker borders cleanly with 8-neighbor BFS until reaching Snowy's real fur
    if stripSticker {
        var queue = [Int]()
        var startX = [Int16](repeating: 0, count: w * h)
        var startY = [Int16](repeating: 0, count: w * h)
        var visited = [Bool](repeating: false, count: w * h)
        for y in 0..<h {
            for x in 0..<w {
                let idx = y * w + x
                if alphas[idx] == 0 {
                    visited[idx] = true
                    startX[idx] = Int16(x)
                    startY[idx] = Int16(y)
                    queue.append(idx)
                }
            }
        }
        var head = 0
        let maxPeel = Double(max(w, h)) * 0.065
        let maxPeel2 = maxPeel * maxPeel
        while head < queue.count {
            let cur = queue[head]
            head += 1
            let cx = cur % w
            let cy = cur / w
            let sx0 = Int(startX[cur])
            let sy0 = Int(startY[cur])
            for dy in -1...1 {
                let ny = cy + dy
                if ny < 0 || ny >= h { continue }
                for dx in -1...1 {
                    if dx == 0 && dy == 0 { continue }
                    let nx = cx + dx
                    if nx < 0 || nx >= w { continue }
                    let nIdx = ny * w + nx
                    if visited[nIdx] { continue }
                    let dist2 = Double((nx - sx0) * (nx - sx0) + (ny - sy0) * (ny - sy0))
                    if dist2 > maxPeel2 { continue }
                    let np = nIdx * 4
                    let r = Float(srcPx[np]), g = Float(srcPx[np + 1]), b = Float(srcPx[np + 2])
                    let maxC = max(r, max(g, b)), minC = min(r, min(g, b))
                    let sat = maxC > 1.0 ? (maxC - minC) / maxC : 0.0
                    // Peel neutral white sticker ring & drop-shadow fringe; stop when warm fur begins
                    if minC > 214.0 && sat < 0.065 {
                        visited[nIdx] = true
                        startX[nIdx] = Int16(sx0)
                        startY[nIdx] = Int16(sy0)
                        alphas[nIdx] = 0
                        queue.append(nIdx)
                    }
                }
            }
        }
        // Smooth newly peeled sticker boundary gently over 2px for crisp fur anti-aliasing
        var feathered = alphas
        for y in 1..<(h - 1) {
            for x in 1..<(w - 1) {
                let idx = y * w + x
                if alphas[idx] == 0 { continue }
                var sumA = 0
                for dy in -1...1 {
                    for dx in -1...1 {
                        sumA += Int(alphas[(y + dy) * w + (x + dx)])
                    }
                }
                if sumA < 255 * 9 {
                    feathered[idx] = UInt8(min(Int(alphas[idx]), sumA / 9))
                }
            }
        }
        alphas = feathered
    }

    // Pass 1b (real photos): Trapped dark-gap & dark-curtain fringe killer surrounded by bright white fur!
    var badSeed = [Bool](repeating: false, count: w * h)
    if realPhoto {
        var adjusted = alphas
        for y in 2..<(h - 2) {
            for x in 2..<(w - 2) {
                let idx = y * w + x
                let a = alphas[idx]
                if a == 0 { continue }
                let p = idx * 4
                let r = Float(srcPx[p]), g = Float(srcPx[p + 1]), b = Float(srcPx[p + 2])
                let lum = (r + g + b) / 3.0
                let maxC = max(r, max(g, b)), minC = min(r, min(g, b))
                let sat = maxC > 1.0 ? (maxC - minC) / maxC : 0.0
                if lum >= 152.0 || sat >= 0.22 { continue }

                // Check outer border zone within 12px of background
                var nearBg = false
                outerCheck: for dy in stride(from: -12, through: 12, by: 3) {
                    let ny = y + dy
                    if ny < 0 || ny >= h { nearBg = true; break outerCheck }
                    for dx in stride(from: -12, through: 12, by: 3) {
                        let nx = x + dx
                        if nx < 0 || nx >= w || alphas[ny * w + nx] == 0 { nearBg = true; break outerCheck }
                    }
                }
                if !nearBg { continue }

                var brightSolid = 0
                var darkSolid = 0
                for dy in stride(from: -11, through: 11, by: 2) {
                    let ny = y + dy
                    if ny < 0 || ny >= h { continue }
                    for dx in stride(from: -11, through: 11, by: 2) {
                        let nx = x + dx
                        if nx < 0 || nx >= w { continue }
                        let nIdx = ny * w + nx
                        if alphas[nIdx] >= 245 {
                            let np = nIdx * 4
                            let nLum = (Float(srcPx[np]) + Float(srcPx[np + 1]) + Float(srcPx[np + 2])) / 3.0
                            if nLum > 165.0 { brightSolid += 1 }
                            else if nLum < 92.0 { darkSolid += 1 }
                        }
                    }
                }
                if brightSolid >= 2 && darkSolid <= 6 {
                    badSeed[idx] = true
                    if lum < 96.0 {
                        adjusted[idx] = 0
                    } else if a < 252 {
                        let keepFrac = max(0.0, (lum - 96.0) / 56.0) * 0.55
                        adjusted[idx] = UInt8(Float(a) * keepFrac)
                    }
                }
            }
        }
        alphas = adjusted
    }

    // Pass 2: 12-pass inward-to-outward foreground color bleeding
    // Seeds ONLY from true deep interior fur so edge background colors never bleed outward!
    var bleedR = [Float](repeating: 0, count: w * h)
    var bleedG = [Float](repeating: 0, count: w * h)
    var bleedB = [Float](repeating: 0, count: w * h)
    var hasCol = [Bool](repeating: false, count: w * h)

    for y in 1..<(h - 1) {
        for x in 1..<(w - 1) {
            let idx = y * w + x
            if alphas[idx] < 248 || badSeed[idx] { continue }
            if studioMode && !realPhoto {
                // Require 1px interior cushion so JPEG white anti-alias pixels on brown ears never seed white!
                var deep = true
                for dy in -1...1 {
                    for dx in -1...1 {
                        if alphas[(y + dy) * w + (x + dx)] < 250 { deep = false; break }
                    }
                    if !deep { break }
                }
                if !deep { continue }
                let p = idx * 4
                let minC = min(Float(srcPx[p]), min(Float(srcPx[p + 1]), Float(srcPx[p + 2])))
                if minC > 246.0 { continue }
            }
            let p = idx * 4
            bleedR[idx] = Float(srcPx[p])
            bleedG[idx] = Float(srcPx[p + 1])
            bleedB[idx] = Float(srcPx[p + 2])
            hasCol[idx] = true
        }
    }

    for _ in 0..<12 {
        var nextHas = hasCol
        var nextR = bleedR
        var nextG = bleedG
        var nextB = bleedB
        var changed = false

        for y in 0..<h {
            for x in 0..<w {
                let idx = y * w + x
                if hasCol[idx] { continue }
                var sr: Float = 0, sg: Float = 0, sb: Float = 0, cnt: Float = 0
                for dy in -1...1 {
                    let ny = y + dy
                    if ny < 0 || ny >= h { continue }
                    for dx in -1...1 {
                        if dx == 0 && dy == 0 { continue }
                        let nx = x + dx
                        if nx < 0 || nx >= w { continue }
                        let nIdx = ny * w + nx
                        if hasCol[nIdx] {
                            sr += bleedR[nIdx]
                            sg += bleedG[nIdx]
                            sb += bleedB[nIdx]
                            cnt += 1.0
                        }
                    }
                }
                if cnt > 0 {
                    nextR[idx] = sr / cnt
                    nextG[idx] = sg / cnt
                    nextB[idx] = sb / cnt
                    nextHas[idx] = true
                    changed = true
                }
            }
        }
        hasCol = nextHas
        bleedR = nextR
        bleedG = nextG
        bleedB = nextB
        if !changed { break }
    }

    var out = [UInt8](repeating: 0, count: w * h * 4)
    for idx in 0..<(w * h) {
        let a = alphas[idx]
        if a == 0 { continue }
        let p = idx * 4
        var r = Float(srcPx[p])
        var g = Float(srcPx[p + 1])
        var b = Float(srcPx[p + 2])

        if (a < 248 || badSeed[idx]) && hasCol[idx] {
            let tEdge = Float(a) / 248.0
            let mix = badSeed[idx] ? 1.0 : (1.0 - tEdge * tEdge)
            r = r * (1.0 - mix) + bleedR[idx] * mix
            g = g * (1.0 - mix) + bleedG[idx] * mix
            b = b * (1.0 - mix) + bleedB[idx] * mix
        }

        let af = Float(a) / 255.0
        out[p]     = UInt8(max(0, min(255, Int(r * af))))
        out[p + 1] = UInt8(max(0, min(255, Int(g * af))))
        out[p + 2] = UInt8(max(0, min(255, Int(b * af))))
        out[p + 3] = a
    }

    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let bmp = CGContext(
        data: &out, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ), let fullOut = bmp.makeImage() else { return nil }

    if !tight && !squareBust { return fullOut }

    // Find tight bounding box
    var minX = w, minY = h, maxX = 0, maxY = 0
    for y in 0..<h {
        for x in 0..<w {
            if alphas[y * w + x] > 12 {
                if x < minX { minX = x }
                if x > maxX { maxX = x }
                if y < minY { minY = y }
                if y > maxY { maxY = y }
            }
        }
    }
    if maxX <= minX || maxY <= minY { return fullOut }

    if squareBust {
        // Place the portrait cleanly inside a 682x682 square bust canvas with generous top breathing room
        // so heads, ears, and goggles fit comfortably inside the orange circle without edge clipping!
        let bw = maxX - minX + 1
        let bh = maxY - minY + 1
        guard let tightCG = fullOut.cropping(to: CGRect(x: minX, y: minY, width: bw, height: bh)) else { return fullOut }
        let outS = 682
        var sqBuf = [UInt8](repeating: 0, count: outS * outS * 4)
        let sqCtx = CGContext(
            data: &sqBuf, width: outS, height: outS, bitsPerComponent: 8, bytesPerRow: outS * 4,
            space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )!
        sqCtx.interpolationQuality = .high
        let targetW = CGFloat(outS) * 0.78
        let scaleByW = targetW / CGFloat(bw)
        let scaleByH = (CGFloat(outS) * 0.88) / CGFloat(bh)
        // For tall upright/full-body photos (like ski, side-eye, tilt), frame upper head/chest generously
        let sc = bh > Int(Double(bw) * 1.15) ? min(scaleByW * 1.08, scaleByH * 1.38) : min(scaleByW, scaleByH)
        let dw = CGFloat(bw) * sc
        let dh = CGFloat(bh) * sc
        let drawX = (CGFloat(outS) - dw) / 2.0
        // CGContext origin is bottom-left: top margin ~9% => topY = outS * 0.91 => drawY = topY - dh
        let drawY = CGFloat(outS) * 0.91 - dh
        sqCtx.draw(tightCG, in: CGRect(x: drawX, y: drawY, width: dw, height: dh))
        return sqCtx.makeImage() ?? fullOut
    }

    let pad = 6
    let rx = max(0, minX - pad)
    let ry = max(0, minY - pad)
    let rw = min(w - rx, maxX - minX + 1 + pad * 2)
    let rh = min(h - ry, maxY - minY + 1 + pad * 2)
    return fullOut.cropping(to: CGRect(x: rx, y: ry, width: rw, height: rh)) ?? fullOut
}

for r in 0..<rows {
    for c in 0..<cols {
        let idx = r * cols + c
        if idx >= names.count { break }
        let rect = CGRect(x: c * cw, y: r * ch, width: cw, height: ch)
        guard var cropped = cgFull.cropping(to: rect) else { continue }
        if upscale2x {
            cropped = lanczosResize(cropped, scale: 2.0)
        }
        let ci = CIImage(cgImage: cropped)
        let req = VNGenerateForegroundInstanceMaskRequest()
        let handler = VNImageRequestHandler(ciImage: ci, options: [:])
        try handler.perform([req])
        guard let res = req.results?.first else { continue }

        var chosen = res.allInstances
        if largestOnly && res.allInstances.count > 1 {
            var bestIdx = res.allInstances.first!
            var bestArea = 0
            for inst in res.allInstances {
                if let b = try? res.generateMaskedImage(ofInstances: IndexSet(integer: inst), from: handler, croppedToInstancesExtent: true) {
                    let area = CVPixelBufferGetWidth(b) * CVPixelBufferGetHeight(b)
                    if area > bestArea { bestArea = area; bestIdx = inst }
                }
            }
            chosen = IndexSet(integer: bestIdx)
        }

        let maskBuf = try res.generateScaledMaskForImage(forInstances: chosen, from: handler)
        let maskCI = CIImage(cvPixelBuffer: maskBuf)
        guard let finalCG = makeSoftDecontaminatedPNG(srcCG: cropped, maskCI: maskCI, tight: tightCrop, extraSoft: softFur) else { continue }
        let rep = NSBitmapImageRep(cgImage: finalCG)
        let outURL = outDir.appendingPathComponent(names[idx])
        try rep.representation(using: .png, properties: [:])!.write(to: outURL)
        print("OK \(finalCG.width)x\(finalCG.height) -> \(names[idx])")
    }
}
