require "application_system_test_case"

# The pen held by the host: its own toggle, a pen that stays on, notes in a list. And the
# rule for every pen: what someone has typed is never thrown away under them.
class HostControlsTest < ApplicationSystemTestCase
  setup do
    sign_in_as users(:nityesh)
    execute_script "sessionStorage.clear()"
  end

  test "the host's own button turns the pen on, and it stays on through two notes until it's turned off" do
    visit page_path("hosted")
    assert_no_selector ".redpen-toggle"

    click_button "Change something"
    assert_selector "html[data-redpen-active] [data-redpen-toggle][aria-pressed=true]"

    [ [ "p.intro", "Shorter." ], [ "h1", "Bigger." ] ].each do |element, body|
      find("#page #{element}").click
      fill_in "note[body]", with: body
      click_button "Save"
      assert_selector ".redpen-note", text: body
      assert_selector ".redpen[data-redpen-active]"
    end
    assert_no_selector ".redpen-pin"

    click_button "Change something"
    assert_no_selector "html[data-redpen-active]"
    assert_selector "[data-redpen-toggle][aria-pressed=false]"
  end

  test "a re-rendered toggle still knows the pen is on, and the host's chrome is never picked" do
    visit page_path("hosted")
    click_button "Change something"
    execute_script "const bar = document.querySelector('.bar'); bar.outerHTML = bar.outerHTML.replace('true', 'false')"
    assert_selector "[data-redpen-toggle][aria-pressed=true]"

    execute_script "document.querySelector('.bar').addEventListener('click', event => event.preventDefault())"
    find(".bar a").click
    assert_no_selector ".redpen-composer[data-open]"
  end

  test "picking another element moves the note and keeps the words" do
    visit page_path("hosted")
    click_button "Change something"
    find("#page p.intro").click
    fill_in "note[body]", with: "Half a thought"
    find("#page h1").click

    assert_equal "#page > h1:nth-of-type(1)", find("input[name='note[selector]']", visible: false).value
    assert_equal "Half a thought", find_field("note[body]").value

    click_button "Change something"
    click_button "Change something"
    assert_equal "Half a thought", find_field("note[body]").value
  end

  test "a half-typed note survives a reload, a save forgets it, and cancel throws it away" do
    visit page_path("hosted")
    click_button "Change something"
    find("#page p.intro").click
    fill_in "note[body]", with: "Half a thought"
    page.refresh
    assert_selector ".redpen-composer[data-open]"
    assert_equal "Half a thought", find_field("note[body]").value

    click_button "Save"
    assert_selector ".redpen-note", text: "Half a thought"
    page.refresh
    assert_selector ".redpen-note", text: "Half a thought"
    assert_no_selector ".redpen-composer[data-open]"

    click_button "Change something"
    find("#page h1").click
    fill_in "note[body]", with: "Never mind"
    click_button "Cancel"
    page.refresh
    assert_selector ".redpen-note"
    assert_no_selector ".redpen-composer[data-open]"
  end

  test "deleting a note does not lose the one being typed" do
    Redpen::Note.create!(author: users(:nityesh), path: "/pages/hosted", selector: "#page > h1", body: "Old one.")
    visit page_path("hosted")
    click_button "Change something"
    find("#page p.intro").click
    fill_in "note[body]", with: "Half a thought"
    accept_confirm { click_button "Delete" }
    assert_no_selector ".redpen-note"
    assert_equal "Half a thought", find_field("note[body]").value
  end

  test "a host button opens the composer on an element with words already in it" do
    visit page_path("hosted")
    click_button "Answer"
    assert_equal "Add a quote: ", find_field("note[body]").value
    assert_equal "#page > h1", find("input[name='note[selector]']", visible: false).value
    assert_no_selector "html[data-redpen-active]"
  end

  test "with the pill, turning the pen on again keeps the open note" do
    visit page_path("about")
    click_button "Red pen"
    find("#page p.intro").click
    fill_in "note[body]", with: "Half a thought"
    click_button "Red pen"
    assert_selector ".redpen-composer[data-open]"
    find("#page h1").click
    assert_equal "Half a thought", find_field("note[body]").value
    assert_no_selector ".redpen[data-redpen-active]"
  end

  test "on a phone the sheet holds one thing, and Save is not covered" do
    page.driver.browser.execute_cdp("Emulation.setDeviceMetricsOverride", width: 390, height: 844, deviceScaleFactor: 1, mobile: true)
    Redpen::Note.create!(author: users(:nityesh), path: "/pages/hosted", selector: "#page > h1", body: "Old one.")
    visit page_path("hosted")
    assert_selector ".redpen-note", text: "Old one."
    click_button "Change something"
    assert_no_selector ".redpen-note"
    find("#page p.intro").click
    assert_no_selector ".redpen-note"
    save = find("input[type=submit][value=Save]")
    assert evaluate_script("(() => { const s = document.querySelector('.redpen-composer [type=submit]'), r = s.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === s })()"), save.text
  ensure
    page.driver.browser.execute_cdp("Emulation.clearDeviceMetricsOverride")
  end
end
