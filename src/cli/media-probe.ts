import { PreconditionError } from "../core/errors"
import { parseProbe, type ProbeInfo } from "../core/media-probe"
import { ffprobeArgv } from "../runtime/media"
import type { Ctx } from "./ctx"

export async function probeFile(ctx: Ctx, file: string): Promise<ProbeInfo> {
  const argv = ffprobeArgv(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels", "-of", "json", file])
  const result = await ctx.env.run({ argv })
  const info = parseProbe(result.out)
  if (result.code === 0 && info !== null) return info
  const detail = result.err.trim()
  throw new PreconditionError(detail === "" ? `cannot probe ${file}` : `cannot probe ${file}: ${detail}`)
}
