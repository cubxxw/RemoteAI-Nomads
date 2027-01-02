#!/usr/bin/env swift
import AppKit
import CoreGraphics
import Foundation

let size = 1024
let space = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(
    data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
    space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else { fatalError("bitmap context failed") }

let cream = CGColor(red: 0.98, green: 0.96, blue: 0.90, alpha: 1)
let deep = CGColor(red: 0.03, green: 0.29, blue: 0.28, alpha: 1)
let teal = CGColor(red: 0.05, green: 0.44, blue: 0.40, alpha: 1)
let orange = CGColor(red: 0.84, green: 0.44, blue: 0.14, alpha: 1)

let gradient = CGGradient(
    colorsSpace: space,
    colors: [deep, teal] as CFArray,
    locations: [0, 1]
)!
ctx.drawLinearGradient(
    gradient,
    start: CGPoint(x: 0, y: 0),
    end: CGPoint(x: CGFloat(size), y: CGFloat(size)),
    options: []
)

ctx.setFillColor(CGColor(red: 0.96, green: 0.66, blue: 0.28, alpha: 0.22))
ctx.fillEllipse(in: CGRect(x: 640, y: 620, width: 480, height: 480))

ctx.setFillColor(cream)
ctx.fillEllipse(in: CGRect(x: 142, y: 142, width: 740, height: 740))

ctx.setStrokeColor(deep)
ctx.setLineWidth(16)
ctx.strokeEllipse(in: CGRect(x: 214, y: 214, width: 596, height: 596))

ctx.saveGState()
ctx.translateBy(x: 512, y: 512)
for degree in stride(from: 0, to: 360, by: 45) {
    ctx.saveGState()
    ctx.rotate(by: CGFloat(degree) * .pi / 180)
    ctx.setStrokeColor(degree % 90 == 0 ? deep : teal.copy(alpha: 0.65)!)
    ctx.setLineWidth(degree % 90 == 0 ? 24 : 12)
    ctx.setLineCap(.round)
    let outer: CGFloat = 292
    let inner: CGFloat = degree % 90 == 0 ? 240 : 262
    ctx.move(to: CGPoint(x: 0, y: inner))
    ctx.addLine(to: CGPoint(x: 0, y: outer))
    ctx.strokePath()
    ctx.restoreGState()
}
ctx.restoreGState()

ctx.saveGState()
ctx.translateBy(x: 512, y: 512)
ctx.rotate(by: -.pi / 4)
let needle = CGMutablePath()
needle.move(to: CGPoint(x: 0, y: 222))
needle.addLine(to: CGPoint(x: 62, y: 0))
needle.addLine(to: CGPoint(x: 0, y: -222))
needle.addLine(to: CGPoint(x: -62, y: 0))
needle.closeSubpath()
ctx.addPath(needle)
ctx.setFillColor(orange)
ctx.fillPath()
ctx.setFillColor(cream)
ctx.fillEllipse(in: CGRect(x: -27, y: -27, width: 54, height: 54))
ctx.restoreGState()

ctx.setFillColor(orange)
ctx.fillEllipse(in: CGRect(x: 690, y: 150, width: 200, height: 200))
ctx.setStrokeColor(cream)
ctx.setLineWidth(28)
ctx.setLineCap(.round)
ctx.setLineJoin(.round)
ctx.move(to: CGPoint(x: 750, y: 246))
ctx.addLine(to: CGPoint(x: 792, y: 202))
ctx.addLine(to: CGPoint(x: 838, y: 268))
ctx.strokePath()

guard let image = ctx.makeImage() else { fatalError("image failed") }
let rep = NSBitmapImageRep(cgImage: image)
guard let data = rep.representation(using: .png, properties: [:]) else { fatalError("png failed") }
let output = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "ios/RemoteAINomads/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png")
try data.write(to: output)
print("wrote \(output.path) bytes=\(data.count)")
