import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Box } from "@mui/material"

export type KnobKind = "porcentaje" | "segundos" | "numero"
export type KnobMode = "absoluto" | "relativo"
export type KnobRole = "motor" | "nivel" | "marca"

type KnobProps = {
  label?: string
  value?: number
  kind?: KnobKind
  mode?: KnobMode
  color?: string
  onChange?: (value: number) => void
  open?: boolean
}

function clamp(n: number) {
  return Math.min(100, Math.max(0, n))
}

function valueToDeg(n: number) {
  return -135 + (clamp(n) / 100) * 270
}

function wrapDelta(delta: number) {
  if (delta > 180) return delta - 360
  if (delta < -180) return delta + 360
  return delta
}

function pointerAngle(event: PointerEvent<HTMLDivElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - (rect.left + rect.width / 2)
  const y = event.clientY - (rect.top + rect.height / 2)
  return (Math.atan2(y, x) * 180) / Math.PI
}

function Knob({
  label,
  value = 0,
  kind = "porcentaje",
  mode = "absoluto",
  color = "#fff",
  onChange,
  open = false,
}: KnobProps) {
  const absoluto = mode === "absoluto"
  const shown = absoluto ? clamp(value) : value
  const [current, setCurrent] = useState(shown)
  const drag = useRef<{
    last: number
    value: number
  } | null>(null)

  useEffect(() => {
    if (drag.current) return
    setCurrent(shown)
  }, [shown])

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)

    drag.current = absoluto
      ? { last: event.clientY, value: current }
      : { last: pointerAngle(event), value: current }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return

    if (absoluto) {
      const delta = drag.current.last - event.clientY
      drag.current.last = event.clientY
      const fine = event.shiftKey ? 10 : 3.2
      const next = clamp(drag.current.value + delta / fine)
      drag.current.value = next
      setCurrent(next)
      onChange?.(next)
      return
    }

    const angle = pointerAngle(event)
    const delta = wrapDelta(angle - drag.current.last)
    drag.current.last = angle
    drag.current.value += delta
    setCurrent(drag.current.value)
    onChange?.(drag.current.value)
  }

  function onPointerUp() {
    drag.current = null
  }

  const deg = absoluto ? valueToDeg(current) : current

  return (
    <Box
      data-kind={kind}
      data-mode={mode}
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        display: "flex",
        position: "relative",
      }}
    >
      {label ? (
        <Box
          sx={{
            position: "absolute",
            top: 6,
            left: 0,
            right: 0,
            zIndex: 1,
            fontSize: 10,
            color,
            letterSpacing: 1.2,
            textTransform: "uppercase",
            fontFamily: "ui-monospace, Menlo, monospace",
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          {label}
        </Box>
      ) : null}
      <Box
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        sx={{
          width: "100%",
          height: "100%",
          minWidth: 0,
          minHeight: 0,
          flex: 1,
          borderRadius: "50%",
          border: `1.5px solid ${color}`,
          backgroundColor: open || !absoluto ? `${color}33` : "transparent",
          position: "relative",
          cursor: absoluto ? "ns-resize" : "grab",
          touchAction: "none",
          userSelect: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Box
          sx={{
            width: "16%",
            height: "16%",
            borderRadius: "50%",
            backgroundColor: color,
          }}
        />
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            transform: `rotate(${deg}deg)`,
          }}
        >
          <Box
            sx={{
              position: "absolute",
              left: "50%",
              top: "8%",
              width: "12%",
              height: "12%",
              backgroundColor: color,
              transform: "translateX(-50%)",
              borderRadius: "50%",
            }}
          />
        </Box>
      </Box>
    </Box>
  )
}

export default Knob
