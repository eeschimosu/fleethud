// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FleetHUDKit",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
    ],
    products: [
        .library(
            name: "FleetHUDKit",
            targets: ["FleetHUDKit"]
        ),
    ],
    targets: [
        .target(
            name: "FleetHUDKit",
            resources: [
                .copy("PrivacyInfo.xcprivacy"),
            ],
            swiftSettings: [
                .swiftLanguageMode(.v6),
            ]
        ),
        .testTarget(
            name: "FleetHUDKitTests",
            dependencies: ["FleetHUDKit"],
            swiftSettings: [
                .swiftLanguageMode(.v6),
            ]
        ),
    ]
)
