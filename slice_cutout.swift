import Foundation
import Vision
import CoreImage
import AppKit

// Ultra-soft VFX fur cutout tool:
// - Optional 2x Lanczos upscale before matte refinement (eliminates chunky alpha edges on grid cells)
// - Continuous Vision float matte + inward choke + silky Gaussian feather + subtle organic fur-wisp edge detail
// - Pure-white studio halo suppression + interior-fur color decontamination (eliminates both white & dark outlines!)
//
// Usage: slice_cutout <input> <cols> <rows> <out_dir> <names_comma_sep> [--tight] [--largest-only] [--soft] [--real-photo] [--upscale2x] [--square-bust]
guard CommandLine.arguments.count >= 6 else {
    fputs("Usage: slice_cutout <input> <cols> <rows> <out_dir> <names_comma_sep> [--tight] [--largest-only] [--soft] [--real-photo] [--upscale2x] [--square-bust]\n", stderr)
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
    let scaleFactor: Double = Double(max(w, h)) / 512.0

    // Scale continuous float mask cleanly to srcCG dimensions
    let sx = CGFloat(w) / maskCI.extent.width
    let sy = CGFloat(h) / maskCI.extent.height
    var refinedMask = maskCI.transformed(by: CGAffineTransform(scaleX: sx, y: sy))

    // Inward choke + silky Gaussian feather scaled proportionally to image resolution
    if let erode = CIFilter(name: "CIMorphologyMinimum") {
        erode.setValue(refinedMask, forKey: kCIInputImageKey)
        let baseR: Double = realPhoto ? 3.2 : (extraSoft ? 1.45 : 0.7)
        erode.setValue(max(0.6, baseR * min(1.8, scaleFactor)), forKey: kCIInputRadiusKey)
        if let out = erode.outputImage { refinedMask = out }
    }
    if let blur = CIFilter(name: "CIGaussianBlur") {
        blur.setValue(refinedMask, forKey: kCIInputImageKey)
        let baseB: Double = realPhoto ? 3.4 : (extraSoft ? 2.55 : 1.1)
        blur.setValue(max(1.0, baseB * min(1.8, scaleFactor)), forKey: kCIInputRadiusKey)
        if let out = blur.outputImage { refinedMask = out.cropped(to: extent) }
    }

    guard let maskCG = ciCtx.createCGImage(refinedMask, from: extent) else { return nil }

    let srcPx = rgbaBytes(from: srcCG)
    let maskPx = rgbaBytes(from: maskCG)

    var out = [UInt8](repeating: 0, count: w * h * 4)

    // Pass 1: Silky continuous alpha with subtle fur-wisp organic edge + pure-white studio halo kill
    var alphas = [UInt8](repeating: 0, count: w * h)
    for y in 0..<h {
        for x in 0..<w {
            let idx = y * w + x
            let p = idx * 4
            var m = Float(maskPx[p]) / 255.0

            // On pure #FFFFFF studio sprites, kill outer pure-white halo haze cleanly!
            if !realPhoto && m < 0.85 && m > 0.02 {
                let r = Float(srcPx[p])
                let g = Float(srcPx[p + 1])
                let b = Float(srcPx[p + 2])
                let minC = min(r, min(g, b))
                // Pure studio white (>246 on all channels) in the outer halo band fades rapidly
                if minC > 244.0 {
                    let whiteness = min(1.0, (minC - 244.0) / 11.0)
                    m *= (1.0 - whiteness * 0.72 * (1.0 - m))
                }
            }

            // Subtle organic fur-wisp edge modulation in the semi-transparent band (breaks rigid vector-like edge!)
            if (extraSoft || realPhoto) && m > 0.08 && m < 0.88 {
                let wisp = (furNoise(x / 2, y / 2) * 0.065) + (furNoise(x, y) * 0.035)
                m = max(0.0, min(1.0, m + wisp))
            }

            // Generous velvety smoothstep curve (wide soft fur transition, zero abrupt cliff!)
            let lo: Float = realPhoto ? 0.14 : (extraSoft ? 0.10 : 0.08)
            let hi: Float = realPhoto ? 0.94 : (extraSoft ? 0.94 : 0.90)
            let t = max(0.0, min(1.0, (m - lo) / (hi - lo)))
            // Slightly softer falloff (power 1.15) so outer fur tips feel wispy and feathery
            let smooth = pow(t * t * (3.0 - 2.0 * t), extraSoft || realPhoto ? 1.12 : 1.0)
            alphas[idx] = UInt8(max(0, min(255, Int(smooth * 255.0))))
        }
    }

    // Pass 2: High-quality interior-fur color decontamination
    // Replaces background-contaminated boundary colors with pure interior fur tones!
    let rad = max(3, Int((realPhoto ? 6.5 : 4.5) * min(1.6, scaleFactor)))
    for y in 0..<h {
        for x in 0..<w {
            let idx = y * w + x
            let a = alphas[idx]
            if a == 0 { continue }

            let p = idx * 4
            var r = Float(srcPx[p])
            var g = Float(srcPx[p + 1])
            var b = Float(srcPx[p + 2])

            if a < 252 {
                var sumR: Float = 0, sumG: Float = 0, sumB: Float = 0, sumW: Float = 0
                let step = rad > 5 ? 2 : 1
                var dy = -rad
                while dy <= rad {
                    let ny = y + dy
                    if ny >= 0 && ny < h {
                        var dx = -rad
                        while dx <= rad {
                            let nx = x + dx
                            if nx >= 0 && nx < w {
                                let nIdx = ny * w + nx
                                if alphas[nIdx] >= 250 {
                                    let np = nIdx * 4
                                    let nr = Float(srcPx[np])
                                    let ng = Float(srcPx[np + 1])
                                    let nb = Float(srcPx[np + 2])
                                    // For real photos, slightly downweight suspiciously dark non-fur shadows at edge
                                    let lum = (nr + ng + nb) / 3.0
                                    let wgt: Float = realPhoto ? (lum < 75 ? 0.35 : 1.2) : 1.0
                                    sumR += nr * wgt
                                    sumG += ng * wgt
                                    sumB += nb * wgt
                                    sumW += wgt
                                }
                            }
                            dx += step
                        }
                    }
                    dy += step
                }
                if sumW > 0 {
                    let furR = sumR / sumW
                    let furG = sumG / sumW
                    let furB = sumB / sumW
                    let edgeAmt = 1.0 - (Float(a) / 252.0)
                    let mix = min(1.0, (realPhoto ? 0.72 : 0.45) + edgeAmt * 0.55)
                    r = r * (1.0 - mix) + furR * mix
                    g = g * (1.0 - mix) + furG * mix
                    b = b * (1.0 - mix) + furB * mix
                }
            }

            let af = Float(a) / 255.0
            out[p]     = UInt8(max(0, min(255, Int(r * af))))
            out[p + 1] = UInt8(max(0, min(255, Int(g * af))))
            out[p + 2] = UInt8(max(0, min(255, Int(b * af))))
            out[p + 3] = a
        }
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
        // Place the portrait cleanly inside a 682x682 square bust canvas matching the 3x3 gaze grid framing!
        // Top of head sits at y ≈ 7% from top, centered horizontally, natural bust crop at bottom.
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
        // Fit width generously (~78% of square width) and anchor top of head at ~6% from top so bust fills nicely down to bottom!
        let targetW = CGFloat(outS) * 0.80
        let scaleByW = targetW / CGFloat(bw)
        let scaleByH = (CGFloat(outS) * 0.94) / CGFloat(bh)
        // If tall body, prefer width fit so head size matches big-head gaze sprites!
        let sc = bh > Int(Double(bw) * 1.25) ? min(scaleByW, scaleByH * 1.38) : min(scaleByW, scaleByH)
        let dw = CGFloat(bw) * sc
        let dh = CGFloat(bh) * sc
        let drawX = (CGFloat(outS) - dw) / 2.0
        // CGContext origin is bottom-left! Top of image is outS; top margin 6% => topY = outS * 0.94 => drawY = topY - dh
        let drawY = CGFloat(outS) * 0.94 - dh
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
