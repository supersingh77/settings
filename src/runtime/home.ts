import { homedir } from "node:os"

export function home(): string {
  return process.env.DEV_HOME || homedir()
}
