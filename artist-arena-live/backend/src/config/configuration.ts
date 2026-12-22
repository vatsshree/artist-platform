import { ConfigService } from "@nestjs/config";

export function getNumericConfig(
  config: ConfigService,
  name: string,
  defaultValue: number,
): number {
  const rawValue = config.get<string | number>(name);
  const value = rawValue === undefined ? defaultValue : Number(rawValue);

  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }

  return value;
}
