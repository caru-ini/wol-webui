import { RuleConfigSeverity, type UserConfig } from "@commitlint/types";

const config: UserConfig = {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-empty": [RuleConfigSeverity.Error, "never"],
    "scope-enum": [
      RuleConfigSeverity.Error,
      "always",
      ["web", "server", "shared", "ci", "deps", "repo"],
    ],
    "subject-case": [RuleConfigSeverity.Disabled],
    "header-max-length": [RuleConfigSeverity.Error, "always", 72],
  },
};

export default config;
