using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

sealed class CloseChoiceDialog : Form
{
    public string Choice { get; private set; }
    public bool Remember { get { return remember.Checked && Choice!="return"; } }
    readonly CheckBox remember = new CheckBox();
    readonly Button save = new Button();
    readonly Button background = new Button();
    readonly Button stay = new Button();

    public CloseChoiceDialog()
    {
        Text="拉拉米山谷";
        FormBorderStyle=FormBorderStyle.FixedDialog;
        StartPosition=FormStartPosition.CenterParent;
        ClientSize=new Size(520,238);
        MaximizeBox=false; MinimizeBox=false; ShowInTaskbar=false;
        BackColor=Color.FromArgb(248,238,217);
        Font=new Font("Microsoft YaHei UI",10f);
        var header=new Panel { Dock=DockStyle.Top, Height=48 };
        header.Paint += (s,e) => {
            using(var brush=new LinearGradientBrush(header.ClientRectangle,Color.FromArgb(108,70,40),Color.FromArgb(66,39,24),90f))
                e.Graphics.FillRectangle(brush,header.ClientRectangle);
        };
        var title=new Label {
            Text="要离开山谷了吗？", ForeColor=Color.FromArgb(255,236,196),
            Font=new Font("Microsoft YaHei UI",14f,FontStyle.Bold),
            Location=new Point(20,10), AutoSize=true, BackColor=Color.Transparent
        };
        header.Controls.Add(title);
        Controls.Add(header);
        var note=new Label {
            Text="后台保留小镇状态，未提交的输入会丢失。\n居民继续活动时，付费模型仍可能产生费用。",
            ForeColor=Color.FromArgb(74,52,33), AutoSize=false,
            Location=new Point(24,64), Size=new Size(472,42)
        };
        Controls.Add(note);
        remember.Text="记住我的选择（可在托盘菜单中更改）";
        remember.AutoSize=true;
        remember.Location=new Point(24,118);
        Controls.Add(remember);
        var row=new FlowLayoutPanel {
            Location=new Point(20,166), Size=new Size(480,52),
            FlowDirection=FlowDirection.LeftToRight, WrapContents=false
        };
        save.Text="保存并退出";
        background.Text="留在后台";
        stay.Text="返回游戏";
        foreach(var button in new[]{save,background,stay}) {
            button.Size=new Size(152,42);
            button.FlatStyle=FlatStyle.Flat;
            button.FlatAppearance.BorderColor=Color.FromArgb(124,86,52);
            button.BackColor=Color.FromArgb(255,249,236);
            button.ForeColor=Color.FromArgb(56,37,21);
            button.Font=new Font("Microsoft YaHei UI",10f,FontStyle.Bold);
            row.Controls.Add(button);
        }
        save.BackColor=Color.FromArgb(231,197,142);
        save.Click += (s,e) => Choose("exit");
        background.Click += (s,e) => Choose("background");
        stay.Click += (s,e) => Choose("return");
        Controls.Add(row);
        AcceptButton=save;
        CancelButton=stay;
        Choice="return";
    }

    void Choose(string value)
    {
        Choice=value;
        DialogResult=DialogResult.OK;
        Close();
    }
}
