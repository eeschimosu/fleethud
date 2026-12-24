{
  description = "FleetHUD: read-only telemetry collector and fleet hub for Macs and Linux machines";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "aarch64-darwin"
        "aarch64-linux"
        "x86_64-linux"
      ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAll (pkgs: rec {
        fleethud-agent = pkgs.callPackage ./nix/package.nix { };
        default = fleethud-agent;
      });

      nixosModules.default = import ./nix/module.nix { inherit self; platform = "nixos"; };
      darwinModules.default = import ./nix/module.nix { inherit self; platform = "darwin"; };
    };
}
