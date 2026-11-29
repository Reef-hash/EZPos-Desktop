using System;
using System.Linq;
using System.Net.NetworkInformation;
using System.Text.Json;
using EZPos.Infrastructure.Licensing;

// Prints the device ID computed by the ORIGINAL WPF algorithm, plus the raw adapter table it saw.
//   dotnet run --project spike/DeviceFingerprint            -> human readable
//   dotnet run --project spike/DeviceFingerprint -- --json  -> machine readable (used by scripts/compare-fingerprint.mjs)
namespace FingerprintSpike
{
    internal static class Program
    {
        private static int Main(string[] args)
        {
            var deviceId = DeviceFingerprint.GetDeviceId();

            var adapters = NetworkInterface.GetAllNetworkInterfaces()
                .Select(n => new
                {
                    name = n.Name,
                    description = n.Description,
                    type = n.NetworkInterfaceType.ToString(),
                    status = n.OperationalStatus.ToString(),
                    mac = n.GetPhysicalAddress().ToString(),
                })
                .ToArray();

            if (args.Contains("--json"))
            {
                Console.WriteLine(JsonSerializer.Serialize(new
                {
                    deviceId,
                    culture = System.Globalization.CultureInfo.CurrentCulture.Name,
                    adapters,
                }));
                return 0;
            }

            Console.WriteLine($"DeviceId : {deviceId}");
            Console.WriteLine($"Culture  : {System.Globalization.CultureInfo.CurrentCulture.Name}");
            Console.WriteLine();
            foreach (var a in adapters)
                Console.WriteLine($"{a.status,-14} {a.type,-24} {a.mac,-14} {a.name}");
            return 0;
        }
    }
}
