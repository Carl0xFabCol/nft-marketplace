// The subset of the Seaport 1.6 ABI that Hypermarket uses (calls and events).

const offerItem = {
  type: "tuple",
  components: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifierOrCriteria", type: "uint256" },
    { name: "startAmount", type: "uint256" },
    { name: "endAmount", type: "uint256" },
  ],
} as const

const considerationItem = {
  type: "tuple",
  components: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifierOrCriteria", type: "uint256" },
    { name: "startAmount", type: "uint256" },
    { name: "endAmount", type: "uint256" },
    { name: "recipient", type: "address" },
  ],
} as const

const orderCommon = [
  { name: "offerer", type: "address" },
  { name: "zone", type: "address" },
  { ...offerItem, name: "offer", type: "tuple[]" },
  { ...considerationItem, name: "consideration", type: "tuple[]" },
  { name: "orderType", type: "uint8" },
  { name: "startTime", type: "uint256" },
  { name: "endTime", type: "uint256" },
  { name: "zoneHash", type: "bytes32" },
  { name: "salt", type: "uint256" },
  { name: "conduitKey", type: "bytes32" },
] as const

const orderComponents = {
  type: "tuple",
  components: [...orderCommon, { name: "counter", type: "uint256" }],
} as const

const orderParameters = {
  type: "tuple",
  components: [...orderCommon, { name: "totalOriginalConsiderationItems", type: "uint256" }],
} as const

const order = {
  type: "tuple",
  components: [
    { ...orderParameters, name: "parameters" },
    { name: "signature", type: "bytes" },
  ],
} as const

const spentItem = {
  type: "tuple[]",
  components: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifier", type: "uint256" },
    { name: "amount", type: "uint256" },
  ],
} as const

const receivedItem = {
  type: "tuple[]",
  components: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifier", type: "uint256" },
    { name: "amount", type: "uint256" },
    { name: "recipient", type: "address" },
  ],
} as const

const advancedOrder = {
  type: "tuple",
  components: [
    { ...orderParameters, name: "parameters" },
    { name: "numerator", type: "uint120" },
    { name: "denominator", type: "uint120" },
    { name: "signature", type: "bytes" },
    { name: "extraData", type: "bytes" },
  ],
} as const

const criteriaResolver = {
  type: "tuple[]",
  components: [
    { name: "orderIndex", type: "uint256" },
    { name: "side", type: "uint8" },
    { name: "index", type: "uint256" },
    { name: "identifier", type: "uint256" },
    { name: "criteriaProof", type: "bytes32[]" },
  ],
} as const

export const seaportAbi = [
  {
    type: "function",
    name: "fulfillAdvancedOrder",
    stateMutability: "payable",
    inputs: [
      { ...advancedOrder, name: "advancedOrder" },
      { ...criteriaResolver, name: "criteriaResolvers" },
      { name: "fulfillerConduitKey", type: "bytes32" },
      { name: "recipient", type: "address" },
    ],
    outputs: [{ name: "fulfilled", type: "bool" }],
  },
  {
    type: "function",
    name: "fulfillOrder",
    stateMutability: "payable",
    inputs: [
      { ...order, name: "order" },
      { name: "fulfillerConduitKey", type: "bytes32" },
    ],
    outputs: [{ name: "fulfilled", type: "bool" }],
  },
  {
    type: "function",
    name: "cancel",
    stateMutability: "nonpayable",
    inputs: [{ ...orderComponents, name: "orders", type: "tuple[]" }],
    outputs: [{ name: "cancelled", type: "bool" }],
  },
  {
    type: "function",
    name: "incrementCounter",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [{ name: "newCounter", type: "uint256" }],
  },
  {
    type: "function",
    name: "getOrderHash",
    stateMutability: "view",
    inputs: [{ ...orderComponents, name: "order" }],
    outputs: [{ name: "orderHash", type: "bytes32" }],
  },
  {
    type: "function",
    name: "getOrderStatus",
    stateMutability: "view",
    inputs: [{ name: "orderHash", type: "bytes32" }],
    outputs: [
      { name: "isValidated", type: "bool" },
      { name: "isCancelled", type: "bool" },
      { name: "totalFilled", type: "uint256" },
      { name: "totalSize", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "getCounter",
    stateMutability: "view",
    inputs: [{ name: "offerer", type: "address" }],
    outputs: [{ name: "counter", type: "uint256" }],
  },
  {
    type: "function",
    name: "information",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "version", type: "string" },
      { name: "domainSeparator", type: "bytes32" },
      { name: "conduitController", type: "address" },
    ],
  },
  {
    type: "event",
    name: "OrderFulfilled",
    inputs: [
      { name: "orderHash", type: "bytes32", indexed: false },
      { name: "offerer", type: "address", indexed: true },
      { name: "zone", type: "address", indexed: true },
      { name: "recipient", type: "address", indexed: false },
      { ...spentItem, name: "offer", indexed: false },
      { ...receivedItem, name: "consideration", indexed: false },
    ],
  },
  {
    type: "event",
    name: "OrderCancelled",
    inputs: [
      { name: "orderHash", type: "bytes32", indexed: false },
      { name: "offerer", type: "address", indexed: true },
      { name: "zone", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "CounterIncremented",
    inputs: [
      { name: "newCounter", type: "uint256", indexed: false },
      { name: "offerer", type: "address", indexed: true },
    ],
  },
] as const

/** ERC-2981 royaltyInfo, read to suggest the creator royalty (royalties are optional). */
export const erc2981Abi = [
  {
    type: "function",
    name: "royaltyInfo",
    stateMutability: "view",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "salePrice", type: "uint256" },
    ],
    outputs: [
      { name: "receiver", type: "address" },
      { name: "royaltyAmount", type: "uint256" },
    ],
  },
] as const
