# Mulindah Print Shop

Staff use Mulindah to create Surat Kerja (SK), issue Nota, print receipts, and scan jobs through pickup. The interface is in Indonesian.

## Vercel and Turso

1. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the Vercel project's Production environment. Use the URL and a read/write token from your Turso database.
2. For a fresh database, add `SHOP_ADMIN_PASSWORD` as a Production secret with a password you choose (8–128 characters), then deploy.
3. Open Mulindah and sign in as `admin`. The app applies the database schema and creates the first admin when it connects. An existing active admin keeps their current password. After signing in, remove the setup secret from Vercel and redeploy to apply the change.
4. Create the staff accounts under **Admin → Pengguna**. Cetak staff can enable the sound from **Ruang cetak**.

### Production files on Vercel

In the Mulindah project, open **Storage** and create or select a **Private Blob** store. Connect it to **Production** and select **Add a read-write token env var to this connection**. Check that `BLOB_READ_WRITE_TOKEN` appears under **Settings → Environment Variables** for Production, then redeploy. [Vercel Blob connection settings](https://vercel.com/docs/vercel-blob#connecting-a-store-to-your-projects)

Mulindah stores accounts, orders, and file records in Turso. Staff browsers upload production files directly to Blob. Downloads require an authorized Mulindah account and use a short-lived link. The Windows setup below stores files on the shop PC and supports local backups.

## First setup

Install 64-bit Node.js 24 on the server PC. Keep the project on a local drive and open PowerShell in its folder. The commands below use this workspace.

```powershell
Set-Location 'Y:\Mulindah'
npm.cmd ci --ignore-scripts
npm.cmd run db:seed
npm.cmd run build
npm.cmd run start
```

Choose a password for `admin` during seeding. Open `http://localhost:3000` and use **Admin → Pengguna** to create the staff accounts. The dependency install needs registry access. The install command uses the SQLite package's bundled Windows binary. The built app runs offline on the LAN.

For a test installation, use `npm.cmd run db:seed -- --demo` in place of the seed command above. The script adds example orders and prints a generated password for any newly created `demo-designer`, `demo-foto`, `demo-kasir`, `demo-cetak`, and `demo-pickup` accounts.

For updates, stop the running server or its scheduled task, run `npm.cmd ci --ignore-scripts` if the lockfile changed, then run `npm.cmd run build` and start the server again. SQLite schema updates run automatically when the application opens the database.

## Connect the other devices

1. Run `ipconfig` on the server PC. Find the **IPv4 Address** for the connected Wi-Fi or Ethernet adapter.
2. On each shop device, connect to the same LAN and open the server's address with port 3000, for example `http://192.168.10.2:3000`.
3. If Windows Firewall blocks the connection, allow inbound TCP 3000 on the private shop network. Use an elevated PowerShell window on the server.

   ```powershell
   New-NetFirewallRule -DisplayName 'Mulindah LAN' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet
   ```

The Windows guides show the adapter settings and firewall rule options. [Windows network settings](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/essential-network-settings-and-tasks-in-windows) · [Windows Firewall rule reference](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule?view=win10-ps)

### Give the server a fixed address

Use the router's **DHCP reservation** setting to reserve the server's IP for its connected adapter. `ipconfig /all` shows the adapter's physical address. Select an address in the shop's subnet and reserve it in the router before using it on the other devices.

For a manual Windows configuration, note the current subnet, gateway, and DNS from `ipconfig /all`. In **Settings → Network & internet**, open the connected adapter, edit **IP assignment**, and select **Manual** with IPv4 on. Use a free IP outside the router's automatic address pool and keep the shop's subnet, gateway, and DNS. For a shop on `192.168.10.0/24`, a possible setup is server `192.168.10.2`, subnet mask `255.255.255.0` (prefix length `24`), and gateway `192.168.10.1` if that is the router's address. Use the address for this shop when opening the app.

## Run the shop workflow

- **Designer** creates SKs. **Desain Jadi** accepts files immediately and waits at **Menunggu nota** until Kasir saves the nota, even when it is still unpaid. A revision that voids the nota returns unstarted Desain Jadi items to Kasir. Konter goes directly to Cetak. Items needing design work still require payment approval and design completion.
- **Foto** creates an SK with **Edit**, **Foto**, and **Cetak Foto** items. Enter one **Pas Foto** session per item. **Jumlah cetak** includes the two free prints, even when split across sizes with **Tambah ukuran**. Five prints cost Rp57.000 Express or Rp39.000 Reguler. For prints without a session, choose **Cetak Foto**.
- **Foto Gaya** and **Foto Group** include one free 4R per session. Adjust **Jumlah cetak 4R per sesi** for extra 4R copies or use **Tambah ukuran** for other R sizes. Each session includes the selected quantities, with extra prints charged at their **Ukuran R** rates.
- In **Cetak Foto**, choose **Pas Foto**, **Ukuran R**, or **Canvas**. Use **Tambah ukuran** to add a size and enter **Jumlah cetak** for each row. Pas Foto charges the selected Express or Reguler rate for every print. Ukuran R and Canvas use each size’s own rate and show one combined price on the nota.
- The Foto staff member who took the order can use **Cetak SK** in **Ruang foto** even before Kasir saves the nota. Once the nota exists and all items are printed, select **Selesai cetak**. Hand the SK to **Pick-Up** for scanning. Only that scan marks it **Siap diambil**.
- As Admin, open **Ukuran foto** beside **Stok** in the main navigation. Choose **Ukuran R** or **Canvas**, enter a size such as **5R** and its price per print, then click **Tambah ukuran**. **Pas Foto** sizes use the shared Express and Reguler rates. Open an existing size to change the price or disable it for new orders. Saved notas keep their original prices.
- In **Admin → Jenis dan subjenis**, create a category under **Tambah dan edit kategori** and choose it under **Tambah jenis**. Enable dimensions for items sold by size. Open a product to edit its name, category, base price or availability.
- Under **Kolom surat kerja**, add a dropdown with one choice per line or a checkbox. Open a saved field to edit or deactivate it. **Dropdown bawaan** lets you extend supported built-in lists.
- Under **Harga berdasarkan pilihan**, open a rule to edit it or use **Tambah aturan harga**. Leave unrelated fields at **Semua** and set **Berlaku mulai** to the minimum quantity per SK line. Choose **Harga satuan** for a fixed unit price or **Biaya tambahan** for an extra charge per unit. For example, F4/4 tipis Kupon ArtPaper costs Rp75,000 per book. With perforation, four books cost 4 × Rp80,000.
- Pricing uses the first available amount from the active stock variant, subjenis, matching price rule, active general stock, then jenis. Among fixed rules, more conditions take priority, followed by the highest qualifying minimum and then the most recently created rule. Matching extras are added per unit, using the highest qualifying tier for each set of conditions. A blank price skips that rule. Zero means free. Without a base price, Kasir enters the complete unit price.
- For Baliho, X-Banner, Roll Banner, Albatros and One Way, the designer can check **Konter** on each item. Unchecked uses Umum. This choice appears on the SK only and leaves the design workflow unchanged. One Way Konter starts with four blank rates for Kasir to price manually.
- In **Admin → Jenis dan subjenis**, use **Tarif perhitungan otomatis** to change formula rates. Leave fixed prices blank to use the formula. Matching extra charges still apply. The SK keeps the requested dimensions. Enter mm, cm or m. Baliho, Albatros, One Way and Backlite use the smallest roll that fits and round length up to 10 cm. Baliho, One Way and Backlite always place their shorter side across the roll, so a 200 × 60 Baliho is priced as 60 × 200 on L100. Oversize work needs manual pricing.
- The SK form shows Designers the price as they type, using the same rates as the nota. Until a price appears, the form lists the inputs still needed. If every input is filled and no rate applies, it says so and Kasir enters the price.
- Each nota line and the final total round to the nearest Rp1.000, with a minimum charge of Rp1.000. Notas issued before this rule keep their amounts until their prices, quantities or discount change.
- For Nota, **Perforasi** and **Penomoran** each add Rp5,000 per book. Checking both adds Rp10,000 per book.
- DTF requires at least 50 cm. Exactly 50 cm costs Rp65,000. Longer pieces cost Rp125,000 per metre using the actual length. Bordir uses stitches per piece and the line quantity, with rates of Rp5, Rp4 and Rp3 per stitch starting at 1, 10 and 50 pieces.
- Cutting Stiker Oracal multiplies the area of one piece (width × length in cm) by a rate per cm². The rate depends on that area (from 0, 200, 500, 2,000 and 5,000 cm²) and on whether the SK line has 1–5 or more than 5 pieces. Checking **Rumit** or **Stabilo** adds 65% to the calculated price. Checking both adds 130%.
- For Umbul-umbul, enter the number of pieces requested. The nota bills full lengths of 150 cm wide material at Rp100,000 per metre. Three 75 cm wide pieces, each 2 m long, require two lengths and cost Rp400,000.
- **Kasir** creates the nota, records payment, and scans at pickup after full payment. New notas fill in the saved unit price or leave an editable field if no price is set. Use **Harga khusus** for a one-off price on a line and **Pakai harga standar** to undo it. Changing a default leaves saved notas unchanged.
- Use **Tambah diskon** to apply a percentage or a rupiah amount to the whole nota, including any special prices. Adjust **Harga akhir** to round the total. The nota stores the actual rupiah discount after rounding. **Edit nota** can change or remove it later.
- **Cetak** downloads production files and enters the operator's name to print an SK. Opening the print dialog moves the SK to **Sedang diproses**. Tap the bell in **Ruang cetak** to enable sound for new SKs.
- **Pick-Up** opens directly on **Scan SK Siap Ambil**. Scan the SK when production finishes to mark it **Sudah bisa diambil**. Kasir uses **Scan Pengambilan** when the customer arrives.
- Use the moon or sun button in the menu bar to switch between light and dark mode. Each browser remembers its choice. Printed SKs and notas stay black on white.
- Dashboards and **Pesanan** can be filtered by payment, SK status, jenis and order date, and sorted from newest or oldest. A dashboard filter only searches that role's queue. Use **Pesanan** to search every order.
- **Admin** manages accounts and the product catalog. Open a detail page through **Pesanan** for **Koreksi pesanan** and **Riwayat pesanan**. For unpaid pickup, open **Scan** and enter a reason in the admin override.

Choose the 80 mm roll size in the printer driver, use 100% scale, and turn off browser headers and footers.

### Print nota in one click on Windows

**Simpan nota** saves without printing. **Cetak nota** saves the current form and prints the saved receipt. To reprint, click **Cetak nota** again. Check the payment fields first, since changes will be saved.

1. On the cashier PC, set the physical receipt printer as the Windows default and set its default paper to 80 mm.
2. Install Google Chrome and copy `scripts\kasir.cmd` to the cashier PC's desktop. Double-click it to open `https://mulindah.vercel.app`. For a local or LAN installation, create a shortcut with the shop address as the first argument, for example `"C:\Mulindah\kasir.cmd" "http://localhost:3000"`.
3. Open Mulindah with the launcher each time and sign in. Check the first receipt. Chrome's [kiosk printing switch](https://chromium.googlesource.com/chromium/src/+/lkgr/chrome/common/chrome_switches.h) automatically confirms printing, so a preview may flash briefly. Use this separate Chrome profile only for the trusted shop site. All printing in that profile is automatic, including SKs.

Opening the site in a regular browser still requires confirmation in the [browser print dialog](https://developer.mozilla.org/en-US/docs/Web/API/Window/print).

**Cetak invoice (A5)** beside **Cetak nota** saves the same form and prints an A5 portrait invoice with the shop's address and bank accounts. It uses the nota number and QR, so Pick-Up can scan either document. The address and accounts are in `src/lib/shop.ts`.

The kiosk launcher above sends every print to the default receipt printer. For invoices, open Mulindah in a regular browser window, then choose the A5 printer and A5 paper in the print dialog.

On a tablet, open the HTTPS site, tap **Scan dengan kamera**, and allow camera access. Hold one SK QR code inside the frame. Pick-Up can scan the next SK immediately. Tap **Tutup kamera** to stop. Kasir and Admin reopen the camera for each collection. For a USB scanner, use keyboard mode and send Enter after the SKid. You can also type the SKid and press Enter.

## Track inventory

Only Admin can open **Stok**, see balances and history, or download the Excel count sheet. Choose **Tambah produk** and select a finished product from the SK catalog. Enter the opening balance, minimum balance and pieces deducted per ordered unit. For Stempel, X-Banner and Roll Banner you can track a specific code, material or size. An active variant takes priority over the general product balance.

- When the completion scan moves an SK to **Selesai**, each tracked line deducts its quantity multiplied by its configured rate. Three units at two pieces each deduct six pieces. A balance of four becomes **−2 pcs** under **Minus**. The SK can still finish.
- Unconfigured products and previously completed SKs start without deductions. Repeat scans and customer collection do not deduct twice. Admin corrections to tracked quantities use the original rate. Reopening a tracked line restores the deduction. Deleting an order keeps the recorded usage.
- Use **Stok masuk** for deliveries and **Ganti stok** to set the balance to the physical count and record the reason. **Riwayat stok** shows the operator, date, SK reference where applicable, change and resulting balance. Use **Refresh** to see changes from another device.

## Run automatically at Windows startup

First run the setup and create a production build. Find Node's absolute path with `(Get-Command node).Source`.

In **Task Scheduler**, choose **Create Task** and name it **Mulindah Server**.

1. In **General**, choose a Windows account with access to the local project and select **Run whether user is logged on or not**.
2. In **Triggers**, add **At startup**.
3. In **Actions**, add **Start a program**. Set **Program/script** to the full `node.exe` path, **Add arguments** to `scripts\start.mjs`, and **Start in** to the project folder, for example `Y:\Mulindah`.
4. In **Settings**, clear **Stop the task if it runs longer than** for this task and select the option to keep a single running instance.
5. Stop any manual copy of the server, then run the task from the Task Scheduler Library. Verify that `http://localhost:3000` opens. Recheck it after restarting Windows.

Windows supports both startup and daily triggers. [Windows Task Scheduler reference](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/schtasks-create)

## Backup and restore

The live database is `data/mulindah.sqlite`. Uploaded production files are under `uploads/<SKid>/`. Optional `SHOP_DATA_DIR` and `SHOP_UPLOAD_DIR` settings in `.env.local` let you use other local folders. Both the app and the backup script read those settings.

You can run a backup while the server is running or stopped.

```powershell
npm.cmd run backup -- 'E:\Mulindah-Backup'
```

Each successful run creates a dated folder containing `mulindah.sqlite` and `uploads` with the active production files from that snapshot. The script uses SQLite's backup API to include committed data from the write-ahead log. It retries if a replacement removes a file during the copy. [SQLite backup API](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md#backupdestination-options---promise)

### Schedule a daily backup

In Task Scheduler, create a separate task named **Mulindah Backup**. Pick a daily time after the shop closes, such as 23:00. Use the same **Program/script** and **Start in** values as the server task, with `scripts\backup.mjs "E:\Mulindah-Backup"` in **Add arguments**. Choose an account that can read the live folders and write to the backup drive. Enable running the task after a missed start. Use **Run** to test it and confirm that a dated backup folder appears.

### Restore a backup

1. Stop the server or its scheduled task.
2. Copy the chosen dated backup folder to a new local location, for example `Y:\Mulindah-restored`. Keep the original backup available.
3. Point the project's `.env.local` to the copy of the backup.

   ```dotenv
   SHOP_DATA_DIR=Y:/Mulindah-restored
   SHOP_UPLOAD_DIR=Y:/Mulindah-restored/uploads
   ```

4. Start the server and check a known order, its payment status, and a production file download.
