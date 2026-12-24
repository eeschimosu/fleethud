{ lib, buildGoModule }:

buildGoModule rec {
  pname = "fleethud-agent";
  version = "0.3.0";
  src = lib.fileset.toSource {
    root = ../agent;
    fileset = lib.fileset.unions [
      ../agent/go.mod
      ../agent/cmd
      ../agent/internal
    ];
  };
  vendorHash = null; # standard library only
  env.CGO_ENABLED = 0;
  ldflags = [
    "-s"
    "-w"
    "-X main.version=${version}"
  ];
  meta = {
    description = "Read-only telemetry collector and fleet hub for FleetHUD";
    homepage = "https://fleethud.iglustar.io";
    license = lib.licenses.mit;
    mainProgram = "fleethud-agent";
  };
}
