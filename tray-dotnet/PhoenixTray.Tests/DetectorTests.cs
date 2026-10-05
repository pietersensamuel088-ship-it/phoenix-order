using PhoenixTray.Core;
using Xunit;

public class DetectorTests
{
    [Fact] public void VdfLibrariesParsesAndCollapsesBackslashes()
    {
        var vdf = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Program Files (x86)\\\\Steam\"\n\t}\n\t\"1\"\n\t{\n\t\t\"path\"\t\"D:\\\\Games\"\n\t}\n}";
        Assert.Equal(new[] { @"C:\Program Files (x86)\Steam", @"D:\Games" }, Detector.VdfLibraries(vdf));
    }

    [Theory]
    [InlineData("")]
    [InlineData("garbage {{{ \"path\"")]
    [InlineData("\"path\" \"unterminated")]
    public void VdfLibrariesMalformedIsEmpty(string text) => Assert.Empty(Detector.VdfLibraries(text));
}
