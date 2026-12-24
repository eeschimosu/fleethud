# One option set for both platforms: a hardened systemd service on NixOS, a launchd user agent on macOS.
{ self, platform }:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.services.fleethud-agent;
  fleetFile = pkgs.writeText "fleethud-fleet.json" (builtins.toJSON cfg.fleet);
  command = [
    (lib.getExe cfg.package)
    "--listen"
    cfg.listen
    "--fleet-file"
    "${fleetFile}"
  ]
  ++ lib.optionals (cfg.backupStatusFile != null) [
    "--backup-status-file"
    cfg.backupStatusFile
  ];
in
{
  options.services.fleethud-agent = {
    enable = lib.mkEnableOption "the FleetHUD read-only collector";
    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.fleethud-agent;
      defaultText = lib.literalExpression "fleethud.packages.\${system}.fleethud-agent";
      description = "The fleethud-agent package to run.";
    };
    listen = lib.mkOption {
      type = lib.types.str;
      default = "127.0.0.1:9420";
      description = "Address to bind. Keep it on loopback and reach it through SSH or `tailscale serve`.";
    };
    fleet = lib.mkOption {
      type = (pkgs.formats.json { }).type;
      default = { };
      example = {
        role = "Hub";
        peers = [
          {
            id = "gpu-01";
            url = "http://127.0.0.1:9421";
          }
        ];
      };
      description = "Contents of the fleet file. It ends up world-readable in the Nix store: use tokenFile, never a token.";
    };
    backupStatusFile = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      description = "JSON file that reports the last backup.";
    };
  }
  // lib.optionalAttrs (platform == "nixos") {
    user = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      description = "Run as this user so quotas and lanes in ~/.fleethud are included. By default a throwaway user runs it.";
    };
  };

  config = lib.mkIf cfg.enable (
    if platform == "nixos" then
      {
        systemd.services.fleethud-agent = {
          description = "FleetHUD read-only collector";
          wantedBy = [ "multi-user.target" ];
          wants = [ "network-online.target" ];
          after = [ "network-online.target" ];
          path = [
            config.systemd.package
            "/run/current-system/sw" # nvidia-smi, when the driver is installed
          ];
          serviceConfig = {
            ExecStart = lib.escapeShellArgs command;
            Restart = "on-failure";
            NoNewPrivileges = true;
            ProtectSystem = "strict";
            PrivateTmp = true;
          }
          // (
            if cfg.user == null then
              {
                DynamicUser = true;
                ProtectHome = true;
              }
            else
              {
                User = cfg.user;
                ProtectHome = "read-only";
              }
          );
        };
      }
    else
      {
        launchd.user.agents.fleethud-agent.serviceConfig = {
          ProgramArguments = command;
          RunAtLoad = true;
          KeepAlive = true;
          StandardErrorPath = "/tmp/fleethud-agent.log";
        };
      }
  );
}
