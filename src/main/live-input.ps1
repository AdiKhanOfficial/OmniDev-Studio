$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing,WindowsBase,UIAutomationClient,UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class LiveInput {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [StructLayout(LayoutKind.Sequential)] struct Input {
 public uint type,alignment;
 public ushort vk,scan;
 public uint flags,time;
 public uint mouseFlags; public uint mouseTime; public IntPtr mouseExtra;
 }
 [DllImport("user32.dll")] static extern uint SendInput(uint n,Input[] inputs,int size);
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
 [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point p);
 public static void Glide(int x,int y) {
  Point origin,now;
  if(!GetCursorPos(out origin)) throw new Exception("Cursor unavailable");
  double dx=x-origin.x,dy=y-origin.y;
  double distance=Math.Sqrt(dx*dx+dy*dy);
  if(distance==0)return;
  double duration=Math.Min(60,20+distance*0.04);
  var timer=System.Diagnostics.Stopwatch.StartNew();
  int px=origin.x,py=origin.y;
  while(true){
   double t=Math.Min(1,timer.Elapsed.TotalMilliseconds/duration);
   double k=t*t*(3-2*t);
   if(!GetCursorPos(out now)||now.x!=px||now.y!=py) throw new Exception("Cursor interrupted");
   px=(int)Math.Round(origin.x+dx*k);
   py=(int)Math.Round(origin.y+dy*k);
   if(!SetCursorPos(px,py))throw new Exception("Cursor denied");
   if(t>=1)break;
   System.Threading.Thread.Sleep(4);
  }
  if(!GetCursorPos(out now)||now.x!=x||now.y!=y)throw new Exception("Cursor constrained");
 }
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 public static void Chord(ushort[] keys) {
  foreach(int modifier in new[]{16,17,18,91,92})
   if(GetAsyncKeyState(modifier)<0) throw new Exception("Release held modifiers");
  var events=new Input[keys.Length*2];
  for(int i=0;i<keys.Length;i++){
   ushort key=keys[i];
   uint flags=((key>=33 && key<=40)||key==45||key==46)?1u:0u;
   events[i]=new Input{type=1,vk=key,flags=flags};
   events[events.Length-1-i]=new Input{type=1,vk=key,flags=flags|2u};
  }
  int size=Marshal.SizeOf(typeof(Input));
  uint sent=SendInput((uint)events.Length,events,size);
  if(sent!=events.Length){
   if(sent>0){
    int held=Math.Min((int)sent,events.Length-(int)sent);
    var release=new Input[held];
    Array.Copy(events,events.Length-held,release,0,held);
    SendInput((uint)held,release,size);
   }
   throw new Exception("Key input denied");
  }
 }
 public static void Send(string text,int wheel) {
 var list=new System.Collections.Generic.List<Input>();
 if(!String.IsNullOrEmpty(text)) {
 foreach(char c in text){
 list.Add(new Input{type=1,scan=c,flags=4});
 list.Add(new Input{type=1,scan=c,flags=6});
 }
 } else if(wheel!=0) list.Add(new Input{time=(uint)wheel,mouseFlags=2048});
 else foreach(int f in new[]{2,4}) list.Add(new Input{mouseFlags=(uint)f});
 if(SendInput((uint)list.Count,list.ToArray(),Marshal.SizeOf(typeof(Input)))!=list.Count) throw new Exception("Input denied");
 }
}
"@
[void][LiveInput]::SetProcessDPIAware()
$walker=[System.Windows.Automation.TreeWalker]::ControlViewWalker
function Visible($target){
 $root=[System.Windows.Automation.AutomationElement]::FromHandle([LiveInput]::GetForegroundWindow())
 $queue=New-Object System.Collections.Queue
 $queue.Enqueue($root)
 $budget=300
 while($queue.Count){
  $item=$queue.Dequeue()
  $info=$item.Current
  if($info.IsOffscreen){continue}
  $rect=$info.BoundingRectangle
  $label=$info.Name
  if($rect.IntersectsWith($display) -and $label -and $label.Length -lt 160){
   if($label.IndexOf($target,[StringComparison]::OrdinalIgnoreCase) -ge 0){return $true}
   if($target -eq 'contact form' -and $label -match 'contact (us|me)|get in touch'){return $true}
  }
  $child=$walker.GetFirstChild($item)
  while($child -and $budget -gt 0){
   $queue.Enqueue($child)
   $budget--
   $child=$walker.GetNextSibling($child)
  }
 }
 return $false
}
# Pre-allocate reusable capture buffers
$capW=0;$capH=0;$capBmp=$null;$capGfx=$null
$jpegCodec=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|Where-Object{$_.MimeType -eq 'image/jpeg'}
$jpegParams=New-Object Drawing.Imaging.EncoderParameters(1)
$jpegParams.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]55)
$stream=[IO.MemoryStream]::new(262144)
while($line=[Console]::ReadLine()){
 $a=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
 $w=[LiveInput]::GetSystemMetrics(0)
 $h=[LiveInput]::GetSystemMetrics(1)
 if($a.width -and ($w -ne $a.width -or $h -ne $a.height)){throw 'Display changed'}
 $found=$false
 if($a.action -eq 'key'){[LiveInput]::Chord($a.keys)}
 if($a.action -eq 'sequence'){
  $window=[LiveInput]::GetForegroundWindow()
  $first=$true
  foreach($entry in $a.inputs){
   if(!$first){Start-Sleep -Milliseconds 12}
   $first=$false
   if($window -eq [IntPtr]::Zero -or [LiveInput]::GetForegroundWindow() -ne $window){throw 'Foreground changed'}
   if($entry.keys){[LiveInput]::Chord($entry.keys)}
   else{[LiveInput]::Send($entry.text,0)}
  }
 }
 if($a.action -eq 'type'){[LiveInput]::Send($a.text,0)}
 if($a.action -in 'click','scroll'){
  $display=[Windows.Rect]::new(0,0,$w,$h)
  if($a.action -eq 'click'){
   [LiveInput]::Glide($a.x,$a.y)
   [LiveInput]::Send($null,0)
   if($a.target){
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do{
     Start-Sleep -Milliseconds 40
     if(Visible $a.target){$found=$true;break}
    }while($timer.ElapsedMilliseconds -lt 2000)
   }
  }
  else {
   if(![LiveInput]::SetCursorPos($a.x,$a.y)){throw 'Cursor denied'}
   for($i=0;$i -le $a.steps;$i++){
    if($a.target -and (Visible $a.target)){$found=$true;break}
    if($i -eq $a.steps){break}
    [LiveInput]::Send($null,(-120*$a.delta))
    if($a.target){Start-Sleep -Milliseconds 80}
   }
  }
 }
 if($a.action -ne 'frame' -and !$a.target){Start-Sleep -Milliseconds 16}
 # Reuse bitmap/graphics if display size unchanged
 if($w -ne $capW -or $h -ne $capH){
  if($capGfx){$capGfx.Dispose()}
  if($capBmp){$capBmp.Dispose()}
  $capBmp=[Drawing.Bitmap]::new($w,$h)
  $capGfx=[Drawing.Graphics]::FromImage($capBmp)
  $capW=$w;$capH=$h
 }
 $stream.SetLength(0)
 try{
  $capGfx.CopyFromScreen(0,0,0,0,$capBmp.Size)
  $capBmp.Save($stream,$jpegCodec,$jpegParams)
  [Console]::WriteLine("$w $h $found "+[Convert]::ToBase64String($stream.GetBuffer(),0,[int]$stream.Length))
 }catch{
  # Display may have changed mid-capture; force realloc next loop
  $capW=0;$capH=0
  throw
 }
}



