# Volcado completo de la base publicada + datos para compararla con supabase/schema.sql.
# Lo corre el usuario. Solo lee: no cambia nada en la base.
# Pide la clave de la base (no la muestra ni la guarda). Los archivos quedan FUERA del repo.
# (Sin acentos en los mensajes: PowerShell 5.1 los rompe en archivos sin BOM.)
param(
  [string]$Servidor = 'aws-1-sa-east-1.pooler.supabase.com',
  [int]$Puerto = 5432,
  [string]$Usuario = 'postgres.zeuavbkhpvgxlgkcvwwy',
  [string]$Base = 'postgres',
  [string]$Ssl = 'require',
  [string]$Bin = 'C:\Program Files\PostgreSQL\17\bin',
  [string]$Destino = (Join-Path $PSScriptRoot '..\..\Jaby-backups')
)

$ErrorActionPreference = 'Stop'

function Invoke-Pg([string]$Programa, [string[]]$Argumentos) {
  & (Join-Path $Bin $Programa) @Argumentos
  if ($LASTEXITCODE -ne 0) { throw "$Programa fallo (codigo $LASTEXITCODE). El backup NO esta completo." }
}

$carpeta = Join-Path $Destino (Get-Date -Format 'yyyy-MM-dd_HHmm')
New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
$carpeta = (Resolve-Path $carpeta).Path

$pideClave = -not $env:PGPASSWORD
if ($pideClave) {
  $segura = Read-Host 'Clave de la base (no se ve al escribir)' -AsSecureString
  $env:PGPASSWORD = (New-Object System.Net.NetworkCredential('', $segura)).Password
}
$env:PGSSLMODE = $Ssl
$env:PGCLIENTENCODING = 'UTF8'
$conexion = @('-h', $Servidor, '-p', "$Puerto", '-U', $Usuario, '-d', $Base, '-w')

try {
  Write-Host '1/4 Tienda: esquema public y migraciones, con datos'
  $tienda = Join-Path $carpeta 'tienda.dump'
  Invoke-Pg 'pg_dump.exe' ($conexion + @('-Fc', '--no-owner', '-n', 'public', '-n', 'supabase_migrations', '-f', $tienda))

  Write-Host '2/4 Usuarios del admin y registro de Storage, solo datos'
  # Las tablas excluidas son internas de Supabase y el rol postgres no las puede leer o no hacen falta.
  $supa = Join-Path $carpeta 'auth-storage.dump'
  Invoke-Pg 'pg_dump.exe' ($conexion + @('-Fc', '--data-only', '--no-owner', '-n', 'auth', '-n', 'storage',
      '-T', 'auth.schema_migrations', '-T', 'storage.migrations',
      '-T', 'storage.buckets_vectors', '-T', 'storage.vector_indexes', '-f', $supa))

  Write-Host '3/4 Esquema actual, para comparar con supabase/schema.sql'
  Invoke-Pg 'pg_dump.exe' ($conexion + @('--schema-only', '--schema=public', '--no-owner', '-f', (Join-Path $carpeta 'schema-actual.sql')))

  Write-Host '4/4 Revision de solo lectura'
  Invoke-Pg 'psql.exe' ($conexion + @('-X', '-q', '-f', (Join-Path $PSScriptRoot 'revisar-base.sql'), '-o', (Join-Path $carpeta 'revision.txt')))

  # Un volcado que no se puede listar no sirve: se prueba que los dos se puedan leer.
  foreach ($archivo in @($tienda, $supa)) {
    Invoke-Pg 'pg_restore.exe' @('--list', '-f', "$archivo.lista.txt", $archivo)
  }

  Get-ChildItem $carpeta | Select-Object Name, Length | Format-Table -AutoSize | Out-Host
  Write-Host "LISTO. Backup en $carpeta" -ForegroundColor Green
}
finally {
  if ($pideClave) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
  Remove-Item Env:PGSSLMODE, Env:PGCLIENTENCODING -ErrorAction SilentlyContinue
}
