# =====================================================================
#  CAI v70: GIAO DIEN MAT DO CAO (DOT 2) - BAN HANG, KHACH HANG, LEAD
#  Goi v70 da gom ca v69: dung duoc khi main tren GitHub dang o ban v68 (PR #31) HOAC da gop v69.
#  Thu tu: (1) chay script nay -> nhanh v70 len GitHub; (2) Pull Request v70 -> main, cho Vercel deploy xong;
#          (3) neu CHUA tung chay supabase-v69.sql: SAU KHI DEPLOY chay file do (Supabase > SQL Editor).
#          v70 khong co SQL moi. Script nay KHONG chay SQL.
#  Khong co bien moi truong moi, khong doi phien ban du lieu, khong them goi npm.
#
#  Tuong thich Windows PowerShell 5.1 va PowerShell 7: khong dat dau nhay kep trong tham so gui cho git / npm.
#
# Chay trong terminal VS Code:
#   powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\cai-dat-v70.ps1" -Repo "$HOME\3A" -BoQuaBuild
#
# An toan du lieu:
#  - Dung lai neu repo co thay doi chua commit (tru phan do chinh lan cai nay truoc de lai, tren nhanh v70).
#  - Chi ghi de tep ma ban tren main GIONG HET ban v68 hoac v69 (hoac da la ban v70). Tep nao khac (vd sua tay)
#    thi dung lai, liet ke ra, KHONG ghi de gi ca.
#  - Kiem tra lai noi dung tung tep sau khi chep; loi o bat ky buoc nao thi dung, chua day gi len GitHub.
param(
  [string]$Zip = "$HOME\Downloads\3A-CRM-v70.zip",
  [string]$Repo = "$HOME\3A",
  [switch]$BoQuaBuild
)
$ErrorActionPreference = 'Stop'
$Branch = 'v70'
# Dau hieu main: purchase-form.tsx dung ban v68 hoac v69 (v70 khong doi tep nay)
$MarkPath = 'src/crm/modules/supply/purchase-form.tsx'
$MarkV68 = '2c3e06a76c97c38be88267958e8fc8d66deceb73'
$MarkV69 = '508212826fe10fb524409b06251a7f0b96c22fa6'
function Check($msg) { if ($LASTEXITCODE -ne 0) { Write-Host "LOI: $msg (ma $LASTEXITCODE). Dung lai, chua day gi len GitHub." -ForegroundColor Red; exit 1 } }
function Fail($msg) { Write-Host "LOI: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Zip)) { Fail "Khong thay file zip: $Zip" }
git --version | Out-Null
Check 'chua cai Git (tai o git-scm.com)'
if (-not (Test-Path (Join-Path $Repo '.git'))) { Fail "$Repo khong phai repo git. Clone truoc: git clone https://github.com/tranan71291/3a.git $Repo roi chay lai." }
Set-Location $Repo
Write-Host "Repo: $Repo" -ForegroundColor Cyan

$gname = git config user.name
$gmail = git config user.email
if (-not $gname -or -not $gmail) { Write-Host 'LOI: Git tren may nay chua co ten / email. Chay 2 lenh sau roi chay lai script:' -ForegroundColor Red; Write-Host "  git config --global user.name 'Ten cua ban'"; Write-Host "  git config --global user.email 'email-github-cua-ban'"; exit 1 }

# ---- Giai nen va doc danh sach tep (duong dan | blob v68 | blob v69 | blob v70; NEW = chua co) ----
$tmp = Join-Path $env:TEMP ('3a-v70-' + [guid]::NewGuid().ToString('N'))
Expand-Archive -Path $Zip -DestinationPath $tmp
$src = Join-Path $tmp '3A-CRM-v70'
$manifestPath = Join-Path $src 'manifest-v70.txt'
if (-not (Test-Path $manifestPath)) { Remove-Item -Recurse -Force $tmp; Fail 'Zip khong dung goi v70 (thieu manifest-v70.txt)' }
$entries = @(Get-Content $manifestPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
  $p = $_.Split('|'); [pscustomobject]@{ Path = $p[0]; V68 = $p[1]; V69 = $p[2]; New = $p[3] }
})
foreach ($e in $entries) { if (-not $e.New -or -not (Test-Path (Join-Path $src $e.Path))) { Remove-Item -Recurse -Force $tmp; Fail "Zip thieu tep $($e.Path)" } }
Write-Host "Goi v70: $($entries.Count) tep." -ForegroundColor Cyan

# ---- Repo sach (hoac chi con dau vet cua lan cai nay truoc) ----
$dirty = @(git status --porcelain)
Check 'kiem tra trang thai repo'
if ($dirty.Count -gt 0) {
  $branchNow = (git rev-parse --abbrev-ref HEAD).Trim()
  $managed = @($entries | ForEach-Object { $_.Path })
  $paths = $dirty | ForEach-Object { (($_.Substring(3)) -replace '^.* -> ', '').Trim('"') }
  $other = @($paths | Where-Object { $managed -notcontains $_ -and $_ -notmatch '^package-lock\.json$' })
  if ($other.Count -gt 0 -or $branchNow -ne $Branch) {
    Write-Host 'LOI: repo dang co thay doi chua commit:' -ForegroundColor Red; $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "  $_" }
    Write-Host 'Commit / cat (git stash) cac thay doi do roi chay lai.' -ForegroundColor Yellow; Remove-Item -Recurse -Force $tmp; exit 1
  }
  Write-Host 'Repo con thay doi tu lan cai truoc (chi cac tep cua goi, nhanh v70): khoi phuc ve ban da commit roi cai lai.' -ForegroundColor Yellow
  foreach ($e in $entries) {
    git rev-parse --verify --quiet "HEAD:$($e.Path)" | Out-Null
    if ($LASTEXITCODE -eq 0) { git checkout HEAD -- $e.Path; Check "khoi phuc $($e.Path)" }
    else { git rm -q --cached --ignore-unmatch -- $e.Path | Out-Null; if (Test-Path $e.Path) { Remove-Item -Force $e.Path } }
  }
}

git fetch origin
Check 'lay ban moi tu GitHub (git fetch)'
$mainMark = (git rev-parse --verify --quiet "origin/main:$MarkPath")
if ($mainMark) { $mainMark = $mainMark.Trim() }
if ($mainMark -eq $MarkV68) { Write-Host 'Goc: origin/main (ban v68). Goi v70 cai luon phan v69.' -ForegroundColor Cyan }
elseif ($mainMark -eq $MarkV69) { Write-Host 'Goc: origin/main (ban v69).' -ForegroundColor Cyan }
else {
  Remove-Item -Recurse -Force $tmp
  Fail 'main tren GitHub chua o ban v68 / v69. Gop v68 (PR #31) truoc, hoac gui 3A anh chup danh sach Pull Request de kiem tra.'
}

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

# ---- Chi ghi de tep chua bi sua so voi ban v68 / v69 ----
$conflicts = @(); $todo = @(); $same = 0
foreach ($e in $entries) {
  $cur = (git rev-parse --verify --quiet "HEAD:$($e.Path)")
  if ($cur) { $cur = $cur.Trim() } else { $cur = '' }
  if ($cur -eq $e.New) { $same++ }
  elseif (-not $cur) { if ($e.V68 -eq 'NEW' -or $e.V69 -eq 'NEW') { $todo += $e } else { $conflicts += $e.Path } }
  elseif ($cur -eq $e.V68 -or $cur -eq $e.V69) { $todo += $e }
  else { $conflicts += $e.Path }
}
if ($conflicts.Count -gt 0) {
  Write-Host "LOI: cac tep sau tren nhanh $Branch khac ban v68, v69 va v70 (co the da sua tay). KHONG ghi de gi:" -ForegroundColor Red
  $conflicts | ForEach-Object { Write-Host "  $_" }
  Write-Host 'Gui danh sach nay cho 3A de gop thu cong.' -ForegroundColor Yellow
  Remove-Item -Recurse -Force $tmp; exit 1
}
Write-Host "Can chep $($todo.Count) tep; $same tep da la ban v70." -ForegroundColor Cyan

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
  if ($h -ne $e.New) { Fail "Tep $($e.Path) sau khi chep khong dung noi dung goi v70 ($h). Chay lai script." }
}
Write-Host "Da chep va kiem tra du $($entries.Count) tep." -ForegroundColor Green

npm.cmd install --no-audit --no-fund
Check 'npm install'
if ($BoQuaBuild) { Write-Host 'Bo qua build thu (Vercel se build).' -ForegroundColor Yellow } else {
  npm.cmd run build
  Check 'npm run build (neu bao thieu bien moi truong: chay lai voi -BoQuaBuild)'
}

foreach ($e in $entries) { git add -- $e.Path; Check "git add $($e.Path)" }
git add -- package.json package-lock.json
Check 'git add package*.json'
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Khong co gi moi de commit (nhanh $Branch da la ban v70)." -ForegroundColor Yellow }
else {
  # Khong dung dau nhay kep trong loi nhan (Windows PowerShell 5.1 truyen sai cho git)
  $msg = 'v70: giao dien mat do cao dot 2 cho Ban hang, Khach hang, Lead (bo the KPI bao gia / hop dong va dai quy trinh phan lead, dem tren nut loc nhanh; form 2 cot; bo ghi chu huong dan); Che do thu nghiem mo rong: Giam doc Xoa (thu) bao gia, hop dong, khach hang, lead, don ban; gom ca v69 (supabase-v69.sql chay sau khi deploy neu chua chay)'
  git commit -m $msg
  Check 'git commit'
}
git push -u origin $Branch
Check 'git push'
Write-Host ''
Write-Host "Xong nhanh $Branch. Viec tiep theo:" -ForegroundColor Green
Write-Host "  1. GitHub: mo Pull Request tu nhanh $Branch vao main, xem ban Vercel Preview, gop vao main."
Write-Host '     (Neu con Pull Request v69 chua gop: gop v69 truoc hoac dong no - v70 da gom v69.)'
Write-Host '  2. Cho Vercel deploy Production xong (trang thai San sang).'
Write-Host '  3. Neu CHUA tung chay supabase-v69.sql: vao Supabase > SQL Editor chay file do. v70 khong co SQL moi.' -ForegroundColor Yellow
Write-Host '  4. Tai lai trang CRM tren moi may (Ctrl+F5).'
