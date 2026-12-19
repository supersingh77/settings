export type ProbeStream = {
  codec_type?: string
  codec_name?: string
  width?: number
  height?: number
  r_frame_rate?: string
  sample_rate?: string
  channels?: number
  start_time?: string
  tags?: { title?: string }
}

export type ProbeInfo = { streams?: ProbeStream[] }

export function parseProbe(text: string): ProbeInfo | null {
  try {
    return JSON.parse(text) as ProbeInfo
  } catch {
    return null
  }
}

function countOf(info: ProbeInfo, kind: string): number {
  return info.streams?.filter((stream) => stream.codec_type === kind).length ?? 0
}

function streamOf(info: ProbeInfo, kind: string): ProbeStream | undefined {
  return info.streams?.find((stream) => stream.codec_type === kind)
}

export function probeMismatch(first: ProbeInfo, second: ProbeInfo): string | undefined {
  const firstVideo = streamOf(first, "video")
  const secondVideo = streamOf(second, "video")
  if ((firstVideo === undefined) !== (secondVideo === undefined)) return "both inputs need a video stream"
  const firstAudio = streamOf(first, "audio")
  const secondAudio = streamOf(second, "audio")
  if ((firstAudio === undefined) !== (secondAudio === undefined)) return "both inputs need an audio stream"
  const videoCount = countOf(first, "video")
  if (videoCount !== countOf(second, "video")) return `video stream count differs: ${videoCount} vs ${countOf(second, "video")}`
  const audioCount = countOf(first, "audio")
  if (audioCount !== countOf(second, "audio")) return `audio stream count differs: ${audioCount} vs ${countOf(second, "audio")}`
  const pairs: [string, unknown, unknown][] = []
  if (firstVideo !== undefined && secondVideo !== undefined) {
    pairs.push(
      ["video codec", firstVideo.codec_name, secondVideo.codec_name],
      ["width", firstVideo.width, secondVideo.width],
      ["height", firstVideo.height, secondVideo.height],
      ["frame rate", firstVideo.r_frame_rate, secondVideo.r_frame_rate],
    )
  }
  if (firstAudio !== undefined && secondAudio !== undefined) {
    pairs.push(
      ["audio codec", firstAudio.codec_name, secondAudio.codec_name],
      ["sample rate", firstAudio.sample_rate, secondAudio.sample_rate],
      ["channels", firstAudio.channels, secondAudio.channels],
    )
  }
  const difference = pairs.find(([, left, right]) => left !== right)
  return difference === undefined ? undefined : `${difference[0]} differs: ${difference[1]} vs ${difference[2]}`
}

export function audioVideoOffsetMs(info: ProbeInfo): number | undefined {
  const video = streamOf(info, "video")
  const audio = streamOf(info, "audio")
  if (video?.start_time === undefined || audio?.start_time === undefined) return undefined
  const videoStart = Number(video.start_time)
  const audioStart = Number(audio.start_time)
  if (!Number.isFinite(videoStart) || !Number.isFinite(audioStart)) return undefined
  return Math.round((videoStart - audioStart) * 10000) / 10
}
