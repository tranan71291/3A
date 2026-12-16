# =====================================================================
#  CAI v68: TACH "DE XUAT MUA HANG (PR)" VA "DON DAT HANG (PO)"
#  Dung duoc cho repo co main dang o ban v63 (PR #29) HOAC da gop v67.
#   - main o v63: goi nay cai GOP v64 -> v68 (Tro ly AI, Mua hang PR -> PO, BOM & Lenh chuyen doi, v68).
#   - main o v67: chi cai phan v68.
#  Thu tu: (1) chay script nay -> nhanh v68 len GitHub; (2) Pull Request v68 -> main, cho Vercel deploy xong;
#          (3) neu CHUA chay: SAU KHI DEPLOY moi chay supabase-v66.sql roi supabase-v67.sql (Supabase > SQL Editor).
#  v68 KHONG co SQL moi (giu nguyen bang pos va po_guard v66). Script nay KHONG chay SQL.
# =====================================================================
# Khong co bien moi truong moi, khong doi phien ban du lieu, khong them goi npm.
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v68.ps1" -Repo "$HOME\3A"
# Them -BoQuaBuild neu may nay chua co .env.local va build bao thieu bien moi truong (Vercel van build lai).
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai nay truoc de lai, tren nhanh v68).
#  - Chi ghi de tep ma ban tren main GIONG HET ban v63 hoac ban v67 (hoac da la ban v68). Tep nao khac
#    (vd sua tay) thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v68.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v68'
# Dau hieu main: core.tsx dung ban v63 (PR #29) hoac ban v67 (v68 khong sua core.tsx)
$MarkPath = 'src/crm/lib/core.tsx'
$MarkV63 = 'b908502edb85270cda25cc2dc01e969b9c2a84c5'
$MarkV67 = '860e81bed67b7463037fa1419e8e5e6161353155'
function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg (ma $LASTEXITCODE). Dung lai, chua day gi len GitHub." -ForegroundColor Red; exit 1 } }
function Fail($msg) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Zip)) { Fail "Khong thay file zip: $Zip" }
git --version | Out-Null
Check "chua cai Git (tai o git-scm.com)"
if (-not (Test-Path (Join-Path $Repo '.git'))) { Fail "$Repo khong phai repo git. Clone truoc: git clone https://github.com/tranan71291/3a.git `"$Repo`" roi chay lai." }
Set-Location $Repo
Write-Host "Repo: $Repo" -ForegroundColor Cyan

$gname = git config user.name
$gmail = git config user.email
if (-not $gname -or -not $gmail) { Write-Host "LOI: Git tren may nay chua co ten / email. Chay 2 lenh sau roi chay lai script:" -ForegroundColor Red; Write-Host '  git config --global user.name "Ten cua ban"'; Write-Host '  git config --global user.email "email-github-cua-ban"'; exit 1 }

# ---- Giai nen va doc danh sach tep ----
$tmp = Join-Path $env:TEMP ("3a-v68-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v68'
$manifestPath = Join-Path $src 'manifest-v68.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail "Zip khong dung goi v68 (thieu manifest-v68.txt)" }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; V63 = $p[1]; V67 = $p[2]; New = $p[3] }
})
foreach ($e in $entries) { if (-not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v68: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai nay truoc) ----
$dirty = @(git status --porcelain)
Check "kiem tra trang thai repo"
if ($dirty.Count -gt 0) {
  $branchNow = (git rev-parse --abbrev-ref HEAD).Trim()
  $managed = @($entries | ForEach-Object { $_.Path })
  $paths = $dirty | ForEach-Object { (($_.Substring(3)) -replace '^.* -> ', '').Trim('"') }
  $other = @($paths | Where-Object { $managed -notcontains $_ -and $_ -notmatch '^package-lock\.json$' })
  if ($other.Count -gt 0 -or $branchNow -ne $Branch) {
    Write-Host "LOI: repo dang co thay doi chua commit:" -ForegroundColor Red; $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "  $_" }
    Write-Host "Commit / cat (git stash) cac thay doi do roi chay lai." -ForegroundColor Yellow; Remove-Item -Recurse -Force $tmp; exit 1
  }
  Write-Host "Repo con thay doi tu lan cai truoc (chi cac tep cua goi, nhanh v68): khoi phuc ve ban da commit roi cai lai." -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout -- $e.Path; Check "khoi phuc $($e.Path)" } elseif (Test-Path $e.Path) { Remove-Item -Force $e.Path }
  }
}

git fetch origin
Check "lay ban moi tu GitHub (git fetch)"
$mainMark = (git rev-parse --verify --quiet "origin/main:$MarkPath")
if ($mainMark) { $mainMark = $mainMark.Trim() }
if ($mainMark -eq $MarkV63) { $from = 'v63' } elseif ($mainMark -eq $MarkV67) { $from = 'v67' } else {
  Remove-Item -Recurse -Force $tmp
  Fail "main tren GitHub khong o ban v63 (PR #29) cung khong o ban v67. Gui 3A anh chup danh sach Pull Request / nhanh de kiem tra."
}
Write-Host "Goc: origin/main (ban $from)." -ForegroundColor Cyan

git rev-parse --verify --quiet $Branch | Out-Null
if ($LASTEXITCODE -eq 0) {
  git checkout $Branch
  Check "chuyen sang nhanh $Branch"
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git merge --ff-only "origin/$Branch"; Check "cap nhat nhanh $Branch tu GitHub (git merge --ff-only)" }
} else {
  git ls-remote --exit-code --heads origin $Branch | Out-Null
  if ($LASTEXITCODE -eq 0) { git checkout -b $Branch --track "origin/$Branch"; Check "lay nhanh $Branch tu GitHub" }
  else { git checkout --no-track -b $Branch origin/main; Check "tao nhanh $Branch tu origin/main" }
}

# ---- Chi ghi de tep chua bi sua so voi ban v63 / v67 ----
$conflicts = @(); $todo = @(); $same = 0
foreach ($e in $entries) {
  $cur = (git rev-parse --verify --quiet "HEAD:$($e.Path)")
  if ($cur) { $cur = $cur.Trim() } else { $cur = '' }
  if ($cur -eq $e.New) { $same++ }
  elseif (-not $cur -and ($e.V63 -eq 'NEW' -or $e.V67 -eq 'NEW')) { $todo += $e }
  elseif ($cur -and ($cur -eq $e.V63 -or $cur -eq $e.V67)) { $todo += $e }
  else { $conflicts += $e.Path }
}
if ($conflicts.Count -gt 0) {
  Write-Host "LOI: cac tep sau tren nhanh $Branch khac ban v63, v67 va v68 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host "Gui danh sach nay cho 3A de gop thu cong." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v68." -ForegroundColor Cyan

foreach ($e in $todo) {
  $dst = Join-Path $Repo $e.Path
  $dir = Split-Path $dst -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
  Copy-Item -Force (Join-Path $src $e.Path) $dst
}
Remove-Item -Recurse -Force $tmp

# Kiem tra lai noi dung (git hash-object tinh theo cach git luu, khong phu thuoc CRLF/LF)
foreach ($e in $entries) {
  $h = (git hash-object -- $e.Path).Trim()
  Check "doc lai $($e.Path)"
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v68 ($h). Chay lai script." }
}
Write-Host "Da chep va kiem tra du $($entries.Count) tep." -ForegroundColor Green

npm.cmd install --no-audit --no-fund
Check "npm install"
if ($BoQuaBuild) { Write-Host "Bo qua build thu (Vercel se build)." -ForegroundColor Yellow } else {
  npm.cmd run build
  Check "npm run build (neu bao thieu bien moi truong: chay lai voi -BoQuaBuild)"
}

foreach ($e in $entries) { git add -- $e.Path; Check "git add $($e.Path)" }
git add -- package.json package-lock.json
Check "git add package*.json"
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v68)." -ForegroundColor Yellow }
else {
  $v68msg = 'v68: tach De xuat mua hang (PR) va Don dat hang (PO). Form de xuat chi con phan nguoi de xuat (khong don gia, dieu khoan, tam ung, ngay ve, bao gia); "Gui de xuat" luon vao Cho Phong Mua; Phong Mua "Nhan xu ly" roi nhap NCC / gia / dieu khoan trong bang truot; danh sach 2 tab PR / PO. Giu nguyen bang pos va po_guard (khong SQL moi)'
  if ($from -eq 'v63') { $msg = "v64-v68 (gop tu v63): Tro ly AI doc / ghi co xac nhan (v64-v65); De xuat mua hang PR -> PO -> Nhap kho (v66); BOM 1 cap + Lenh chuyen doi (v67); $v68msg. supabase-v66.sql, supabase-v67.sql chay sau khi deploy" }
  else { $msg = $v68msg }
  git commit -m $msg
  Check "git commit"
}
git push -u origin $Branch
Check "git push"
Write-Host ""
Write-Host "Xong nhanh $Branch. Viec tiep theo:" -ForegroundColor Green
Write-Host "  1. GitHub: mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview, gop vao main."
if ($from -eq 'v63') { Write-Host "     Neu dang co Pull Request v67 chua gop: dong PR do (nhanh v68 da gom du v64-v67)." -ForegroundColor Yellow }
Write-Host "  2. Cho Vercel deploy Production xong (trang thai San sang)."
if ($from -eq 'v63') { Write-Host "  3. SAU DO moi vao Supabase > SQL Editor chay supabase-v66.sql, roi supabase-v67.sql (v68 khong co SQL moi)." -ForegroundColor Yellow }
else { Write-Host "  3. v68 khong co SQL moi. Neu truoc day CHUA chay supabase-v66.sql / supabase-v67.sql thi chay sau khi deploy." -ForegroundColor Yellow }
Write-Host "  4. Tai lai trang CRM tren moi may (Ctrl+F5)."
