// React hydrates with the same answers as the server, so rendering to a string shows
// what the first render of a page gets.
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { expect, it, vi } from "vitest"

vi.mock("wagmi", () => ({ useConnection: () => ({ address: "0xabc", chainId: 1, isConnected: true }) }))

import { useWallet } from "./useWallet"

it("has no wallet while React hydrates, even if wagmi has already reconnected one", () => {
  const Probe = () => {
    const { address, chainId, isConnected } = useWallet()
    return createElement("i", null, `${address} ${chainId} ${isConnected}`)
  }
  expect(renderToString(createElement(Probe))).toBe("<i>undefined undefined false</i>")
})
