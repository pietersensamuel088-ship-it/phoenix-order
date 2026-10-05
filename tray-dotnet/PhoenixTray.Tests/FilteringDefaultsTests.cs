using Xunit;

namespace PhoenixTray.Tests;

public class FilteringDefaultsTests
{
    static readonly string[] Lines =
    {
        "Scanner 2 was tripped by Alice (Cop).", "[Printer] You withdrew $25,000", "[DarkRP] You gave Bob $50,000",
        "Bob killed Alice with a gun", "some chat noise", "Player joined the game",
    };

    [Theory]
    [InlineData(false)] // no rules at all
    [InlineData(true)]  // rules present but empty
    public void No_rules_falls_back_to_the_built_in_defaults_never_everything_never_nothing(bool emptyRules)
    {
        var got = Filtering.Apply(Lines, emptyRules ? new Rules() : null);
        Assert.Equal(new[] { Lines[0], Lines[1], Lines[2], Lines[3] }, got);
    }

    [Fact]
    public void Server_rules_take_over_when_present()
    {
        var got = Filtering.Apply(Lines, new Rules { Contains = { "chat noise" } });
        Assert.Equal(new[] { "some chat noise" }, got);
    }
}
