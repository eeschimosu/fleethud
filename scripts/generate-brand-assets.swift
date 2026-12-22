#!/usr/bin/env swift
import AppKit
import CoreGraphics
import Foundation

let fm = FileManager.default
let root = URL(fileURLWithPath: fm.currentDirectoryPath)
let outDir = root.appendingPathComponent("assets/brand")
try fm.createDirectory(at: outDir, withIntermediateDirectories: true)

func color(_ hex: UInt32, alpha: CGFloat = 1.0) -> NSColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return NSColor(srgbRed: r, green: g, blue: b, alpha: alpha)
}

func renderPNG(width: Int, height: Int, path: URL, draw: (CGContext, CGSize) -> Void) throws {
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: width,
        pixelsHigh: height,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else {
        throw NSError(domain: "FleetHUDAssets", code: 1)
    }
    rep.size = NSSize(width: width, height: height)
    NSGraphicsContext.saveGraphicsState()
    guard let nsCtx = NSGraphicsContext(bitmapImageRep: rep) else {
        throw NSError(domain: "FleetHUDAssets", code: 2)
    }
    NSGraphicsContext.current = nsCtx
    let ctx = nsCtx.cgContext
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)
    ctx.interpolationQuality = .high
    draw(ctx, CGSize(width: width, height: height))
    NSGraphicsContext.restoreGraphicsState()
    guard let png = rep.representation(using: .png, properties: [:]) else {
        throw NSError(domain: "FleetHUDAssets", code: 3)
    }
    try png.write(to: path)
}

func fillRoundedRect(_ ctx: CGContext, rect: CGRect, radius: CGFloat, fill: NSColor, stroke: NSColor? = nil, lineWidth: CGFloat = 0) {
    let path = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
    ctx.saveGState()
    ctx.addPath(path)
    ctx.setFillColor(fill.cgColor)
    ctx.fillPath()
    if let stroke, lineWidth > 0 {
        ctx.addPath(path)
        ctx.setStrokeColor(stroke.cgColor)
        ctx.setLineWidth(lineWidth)
        ctx.strokePath()
    }
    ctx.restoreGState()
}

// 1. App Icon (1024x1024 & 180x180 & 32x32)
func drawAppIcon(_ ctx: CGContext, size: CGSize, roundedBackdrop: Bool) {
    let w = size.width
    let h = size.height
    let s = w / 1024.0

    // Warm cream anodized chassis
    let bgRect = CGRect(x: 0, y: 0, width: w, height: h)
    if roundedBackdrop {
        fillRoundedRect(ctx, rect: bgRect, radius: 224 * s, fill: color(0xF5EBD8))
    } else {
        ctx.setFillColor(color(0xF5EBD8).cgColor)
        ctx.fill(bgRect)
    }

    // Subtle warm top-light gradient
    let gradColors = [color(0xFFFDF8, alpha: 0.72).cgColor, color(0xEDE2CC, alpha: 0.45).cgColor] as CFArray
    if let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: gradColors, locations: [0, 1]) {
        ctx.saveGState()
        if roundedBackdrop {
            ctx.addPath(CGPath(roundedRect: bgRect, cornerWidth: 224 * s, cornerHeight: 224 * s, transform: nil))
            ctx.clip()
        }
        ctx.drawLinearGradient(grad, start: CGPoint(x: w / 2, y: h), end: CGPoint(x: w / 2, y: 0), options: [])
        ctx.restoreGState()
    }

    // Precision inner instrument plate
    let plateInset: CGFloat = 92 * s
    let plateRect = bgRect.insetBy(dx: plateInset, dy: plateInset)
    fillRoundedRect(ctx, rect: plateRect, radius: 148 * s, fill: color(0xFAF3E6), stroke: color(0xD9CCB8), lineWidth: max(1.5, 10 * s))

    // Subtle recessed meter ticks (left column)
    let tickColor = color(0xD9CCB8)
    ctx.setFillColor(tickColor.cgColor)
    for i in 0..<5 {
        let ty = plateRect.minY + (132 + CGFloat(i) * 116) * s
        let tw: CGFloat = (i % 2 == 0) ? 48 * s : 28 * s
        let tickRect = CGRect(x: plateRect.minX + 68 * s, y: ty, width: tw, height: max(1.5, 10 * s))
        fillRoundedRect(ctx, rect: tickRect, radius: 5 * s, fill: tickColor)
    }

    // Three ascending tactile telemetry meters (Sage, Terracotta, Sienna)
    let barWidth = 128 * s
    let barGap = 52 * s
    let startX = plateRect.minX + 168 * s
    let baseY = plateRect.minY + 112 * s
    let maxBarH = 560 * s

    let bars: [(CGFloat, UInt32)] = [
        (0.46, 0x5F7D31), // Sage — healthy headroom
        (0.72, 0xB85C3E), // Terracotta — memory load
        (0.95, 0xD97757), // Sienna — peak agent throughput
    ]

    for (index, bar) in bars.enumerated() {
        let bx = startX + CGFloat(index) * (barWidth + barGap)
        // Recessed track
        let trackRect = CGRect(x: bx, y: baseY, width: barWidth, height: maxBarH)
        fillRoundedRect(ctx, rect: trackRect, radius: 36 * s, fill: color(0xEDE2CC))
        // Active level fill
        let activeH = maxBarH * bar.0
        let fillRect = CGRect(x: bx, y: baseY, width: barWidth, height: activeH)
        fillRoundedRect(ctx, rect: fillRect, radius: 36 * s, fill: color(bar.1))

        // Hardware notch highlight near top of active bar
        if activeH > 80 * s {
            let notch = CGRect(x: bx + 26 * s, y: baseY + activeH - 42 * s, width: barWidth - 52 * s, height: max(2, 12 * s))
            fillRoundedRect(ctx, rect: notch, radius: 6 * s, fill: color(0xFFFDF8, alpha: 0.45))
        }
    }

    // Top-left precision status bezel + active sienna LED
    let dotCenter = CGPoint(x: plateRect.minX + 106 * s, y: plateRect.maxY - 118 * s)
    let outerR = 44 * s
    let innerR = 20 * s
    ctx.setFillColor(color(0x1A1614).cgColor)
    ctx.fillEllipse(in: CGRect(x: dotCenter.x - outerR, y: dotCenter.y - outerR, width: outerR * 2, height: outerR * 2))
    ctx.setFillColor(color(0xD97757).cgColor)
    ctx.fillEllipse(in: CGRect(x: dotCenter.x - innerR, y: dotCenter.y - innerR, width: innerR * 2, height: innerR * 2))
}

try renderPNG(width: 1024, height: 1024, path: outDir.appendingPathComponent("AppIcon-1024.png")) { ctx, size in
    drawAppIcon(ctx, size: size, roundedBackdrop: false)
}
try renderPNG(width: 180, height: 180, path: outDir.appendingPathComponent("apple-touch-icon.png")) { ctx, size in
    drawAppIcon(ctx, size: size, roundedBackdrop: true)
}
try renderPNG(width: 32, height: 32, path: outDir.appendingPathComponent("favicon-32.png")) { ctx, size in
    drawAppIcon(ctx, size: size, roundedBackdrop: true)
}

// 2. macOS Menu Bar Monochrome Template Icons (18pt @1x, @2x, @3x)
for scale in [1, 2, 3] {
    let px = 18 * scale
    let name = scale == 1 ? "MenuBarIcon.png" : "MenuBarIcon@\(scale)x.png"
    try renderPNG(width: px, height: px, path: outDir.appendingPathComponent(name)) { ctx, size in
        let s = size.width / 18.0
        let ink = NSColor.black
        // Outer crisp instrument frame
        let frame = CGRect(x: 1.2 * s, y: 1.6 * s, width: 15.6 * s, height: 14.8 * s)
        let path = CGPath(roundedRect: frame, cornerWidth: 3.4 * s, cornerHeight: 3.4 * s, transform: nil)
        ctx.addPath(path)
        ctx.setStrokeColor(ink.cgColor)
        ctx.setLineWidth(1.5 * s)
        ctx.strokePath()

        // Three precision bars
        fillRoundedRect(ctx, rect: CGRect(x: 4.1 * s, y: 4.2 * s, width: 2.3 * s, height: 4.8 * s), radius: 0.9 * s, fill: ink)
        fillRoundedRect(ctx, rect: CGRect(x: 7.85 * s, y: 4.2 * s, width: 2.3 * s, height: 7.4 * s), radius: 0.9 * s, fill: ink)
        fillRoundedRect(ctx, rect: CGRect(x: 11.6 * s, y: 4.2 * s, width: 2.3 * s, height: 9.6 * s), radius: 0.9 * s, fill: ink)

        // Status pulse dot
        ctx.setFillColor(ink.cgColor)
        ctx.fillEllipse(in: CGRect(x: 4.0 * s, y: 11.4 * s, width: 2.5 * s, height: 2.5 * s))
    }
}

// 3. Open Graph Image (1200x630)
try renderPNG(width: 1200, height: 630, path: outDir.appendingPathComponent("og-image.png")) { ctx, size in
    // Warm cream poster background
    ctx.setFillColor(color(0xF5EBD8).cgColor)
    ctx.fill(CGRect(origin: .zero, size: size))

    // Subtle milled outer frame
    fillRoundedRect(ctx, rect: CGRect(x: 28, y: 28, width: 1144, height: 574), radius: 28, fill: color(0xFAF3E6), stroke: color(0xD9CCB8), lineWidth: 2)

    // Left column: Icon mark + Title + Subtitle
    ctx.saveGState()
    ctx.translateBy(x: 84, y: 432)
    drawAppIcon(ctx, size: CGSize(width: 96, height: 96), roundedBackdrop: true)
    ctx.restoreGState()

    let titleAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 72, weight: .bold),
        .foregroundColor: color(0x1A1614),
        .kern: -2.0
    ]
    NSAttributedString(string: "FleetHUD", attributes: titleAttrs).draw(at: NSPoint(x: 84, y: 318))

    let subAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 28, weight: .medium),
        .foregroundColor: color(0x3D2E25)
    ]
    NSAttributedString(string: "Native macOS menu bar & iOS monitor", attributes: subAttrs).draw(at: NSPoint(x: 84, y: 258))
    NSAttributedString(string: "for multi-machine AI coding fleets.", attributes: subAttrs).draw(at: NSPoint(x: 84, y: 218))

    let metaAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.monospacedSystemFont(ofSize: 20, weight: .semibold),
        .foregroundColor: color(0xB85C3E)
    ]
    NSAttributedString(string: "Swift 6  /  SwiftUI  /  WidgetKit  /  Go Agent", attributes: metaAttrs).draw(at: NSPoint(x: 84, y: 102))

    // Right column: Tactile mini HUD instrument card
    let card = CGRect(x: 694, y: 84, width: 424, height: 462)
    fillRoundedRect(ctx, rect: card, radius: 24, fill: color(0xF5EBD8), stroke: color(0xD9CCB8), lineWidth: 2)

    let cardTitleAttrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 20, weight: .bold),
        .foregroundColor: color(0x1A1614)
    ]
    NSAttributedString(string: "4 HOSTS ONLINE", attributes: cardTitleAttrs).draw(at: NSPoint(x: 726, y: 496))

    let hosts: [(String, String, CGFloat, UInt32)] = [
        ("macbook-pro", "CPU 34%  RAM 62%", 0.62, 0x5F7D31),
        ("worker-01", "CPU 78%  RAM 74%", 0.78, 0xD97757),
        ("ci-runner", "CPU 52%  RAM 48%", 0.52, 0xB85C3E),
        ("workstation", "CPU 19%  RAM 41%", 0.41, 0x5F7D31),
    ]

    for (idx, h) in hosts.enumerated() {
        let rowY = 408 - CGFloat(idx) * 76
        fillRoundedRect(ctx, rect: CGRect(x: 722, y: rowY, width: 368, height: 62), radius: 14, fill: color(0xFFFDF8), stroke: color(0xD9CCB8), lineWidth: 1.5)
        ctx.setFillColor(color(h.3).cgColor)
        ctx.fillEllipse(in: CGRect(x: 740, y: rowY + 25, width: 12, height: 12))

        let nameAttr: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 17, weight: .semibold), .foregroundColor: color(0x1A1614)]
        let statAttr: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedDigitSystemFont(ofSize: 14, weight: .medium), .foregroundColor: color(0x7A6558)]
        NSAttributedString(string: h.0, attributes: nameAttr).draw(at: NSPoint(x: 764, y: rowY + 32))
        NSAttributedString(string: h.1, attributes: statAttr).draw(at: NSPoint(x: 764, y: rowY + 11))

        // Mini bar on right
        fillRoundedRect(ctx, rect: CGRect(x: 984, y: rowY + 25, width: 88, height: 12), radius: 6, fill: color(0xEDE2CC))
        fillRoundedRect(ctx, rect: CGRect(x: 984, y: rowY + 25, width: 88 * h.2, height: 12), radius: 6, fill: color(h.3))
    }

    // Bottom quota strip inside OG card
    fillRoundedRect(ctx, rect: CGRect(x: 722, y: 108, width: 368, height: 54), radius: 14, fill: color(0xFAF3E6), stroke: color(0xD97757), lineWidth: 1.5)
    let qAttr: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedDigitSystemFont(ofSize: 15, weight: .bold), .foregroundColor: color(0xA04830)]
    NSAttributedString(string: "Claude Max A  74%  resets 1h 42m", attributes: qAttr).draw(at: NSPoint(x: 742, y: 126))
}

print("Generated FleetHUD brand assets in \(outDir.path)")
