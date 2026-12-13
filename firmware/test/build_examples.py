"""Compile all seven sketches with the installed Arduino CLI and board cores."""
import argparse
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
BOARDS = {
    "avr": ("1.8.8", "uno nano mega leonardo micro pro"),
    "megaavr": ("1.8.8", "nona4809 uno2018"),
    "sam": ("1.6.12", "arduino_due_x"),
    "samd": ("1.8.14", "nano_33_iot mkrwifi1010 mkrzero arduino_zero_native"),
    "renesas_uno": ("1.6.0", "minima unor4wifi nanor4"),
    "mbed_nano": ("4.6.0", "nano33ble nanorp2040connect"),
    "mbed_rp2040": ("4.6.0", "pico"),
    "esp32": ("2.0.18-arduino.5", "nano_nora"),
}

def run(*args):
    subprocess.run(["arduino-cli", *args], check=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--family", choices=BOARDS, help="Default is all families")
    parser.add_argument("--install", action="store_true",
                        help="Install the selected cores and optional VL53L0X dependency")
    args = parser.parse_args()
    if args.install:
        run("core", "update-index")
        run("lib", "install", "VL53L0X@1.3.1")
    examples = sorted(ROOT.glob("examples/*/*.ino"))
    if not examples:
        raise SystemExit("No examples found")
    count = 0
    for family, (version, boards) in BOARDS.items():
        if args.family and family != args.family:
            continue
        if args.install:
            run("core", "install", f"arduino:{family}@{version}")
        for board in boards.split():
            fqbn = f"arduino:{family}:{board}"
            for sample in examples:
                print(f"{fqbn} / {sample.stem}", flush=True)
                run("compile", "--jobs", "2", "--fqbn", fqbn, "--library", str(ROOT),
                    str(sample.parent))
                count += 1
    print(f"Compiled {count} board/sketch combinations.")

if __name__ == "__main__":
    main()
