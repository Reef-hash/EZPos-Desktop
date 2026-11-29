// Network adapter enumeration through GetAdaptersAddresses (iphlpapi.dll).
//
// Why not os.networkInterfaces()? The WPF DeviceFingerprint filters on OperationalStatus and
// NetworkInterfaceType (Loopback/Tunnel) and orders by the friendly adapter name. Node's API exposes
// neither the status nor the type, and it silently drops adapters that are Up but have no IP address.
// .NET's NetworkInterface on Windows is itself a thin wrapper over this same Win32 call, so reading
// it directly gives us the same raw data the C# code sees.
import koffi from 'koffi'

const iphlpapi = koffi.load('iphlpapi.dll')

// IP_ADAPTER_ADDRESSES_LH, x64 layout, truncated after OperStatus (everything we need).
const ADAPTER = koffi.struct('IP_ADAPTER_ADDRESSES_LH', {
  Length: 'uint32_t',
  IfIndex: 'uint32_t',
  Next: 'void *',
  AdapterName: 'str',
  FirstUnicastAddress: 'void *',
  FirstAnycastAddress: 'void *',
  FirstMulticastAddress: 'void *',
  FirstDnsServerAddress: 'void *',
  DnsSuffix: 'str16',
  Description: 'str16',
  FriendlyName: 'str16',
  PhysicalAddress: koffi.array('uint8_t', 8),
  PhysicalAddressLength: 'uint32_t',
  Flags: 'uint32_t',
  Mtu: 'uint32_t',
  IfType: 'uint32_t',
  OperStatus: 'int32_t',
})

const GetAdaptersAddresses = iphlpapi.func(
  'uint32_t GetAdaptersAddresses(uint32_t family, uint32_t flags, void *reserved, _Inout_ void *addresses, _Inout_ uint32_t *size)',
)

const AF_UNSPEC = 0
const ERROR_SUCCESS = 0
const ERROR_BUFFER_OVERFLOW = 111

/** IANA ifType values the C# code compares against (System.Net.NetworkInformation.NetworkInterfaceType). */
export const IF_TYPE_LOOPBACK = 24
export const IF_TYPE_TUNNEL = 131
/** IF_OPER_STATUS: IfOperStatusUp == OperationalStatus.Up */
export const OPER_STATUS_UP = 1

export interface NetAdapter {
  /** Friendly name, e.g. "Wi-Fi" — what .NET exposes as NetworkInterface.Name. */
  name: string
  description: string
  ifType: number
  operStatus: number
  /** Uppercase hex without separators — same as PhysicalAddress.ToString() in .NET. Empty if none. */
  mac: string
}

export function readAdapters(): NetAdapter[] {
  // Flags = 0: matches what .NET passes for NetworkInterface.GetAllNetworkInterfaces()
  // (no GAA_FLAG_INCLUDE_ALL_INTERFACES). Verified against the C# tool in spike/DeviceFingerprint.
  const flags = 0
  const size = [0]
  let status = GetAdaptersAddresses(AF_UNSPEC, flags, null, null, size)
  if (status !== ERROR_BUFFER_OVERFLOW) {
    throw new Error(`GetAdaptersAddresses sizing call failed with ${status}`)
  }

  // The adapter list can grow between the sizing call and the real call; retry a few times.
  let buffer = Buffer.alloc(size[0]!)
  for (let attempt = 0; attempt < 3; attempt++) {
    status = GetAdaptersAddresses(AF_UNSPEC, flags, null, buffer, size)
    if (status !== ERROR_BUFFER_OVERFLOW) break
    buffer = Buffer.alloc(size[0]!)
  }
  if (status !== ERROR_SUCCESS) throw new Error(`GetAdaptersAddresses failed with ${status}`)

  const adapters: NetAdapter[] = []
  // First node lives at the start of the buffer; subsequent nodes are reached through `Next`
  // (pointers into the same buffer, which stays alive for the duration of the loop).
  let node: Record<string, unknown> | null = koffi.decode(buffer, ADAPTER) as Record<string, unknown>
  while (node) {
    const len = node.PhysicalAddressLength as number
    const mac = (Array.from(node.PhysicalAddress as number[]).slice(0, len) as number[])
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    adapters.push({
      name: (node.FriendlyName as string) ?? '',
      description: (node.Description as string) ?? '',
      ifType: node.IfType as number,
      operStatus: node.OperStatus as number,
      mac,
    })
    const next: unknown = node.Next
    node = next ? (koffi.decode(next, ADAPTER) as Record<string, unknown>) : null
  }
  return adapters
}
