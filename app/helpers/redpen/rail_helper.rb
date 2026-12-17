module Redpen
  module RailHelper
    # The pen on a page the host lays out. One line in the layout, for whoever may pen:
    #
    #   <%= redpen_rail if signed_in? %>
    #
    # Render it as the last child of <body>: an ancestor with transform or overflow
    # would clip the pins.
    #
    # A host with its own place for the pen says how it should behave:
    #
    #   pill: false      no pill in the corner; an element with data-redpen-toggle turns the pen on
    #   stay_on: true    the pen stays on after a note, until it's turned off
    #   list: true       notes in a panel beside the page, a sheet on phones, instead of pins
    #   ignore: ".bar"   the host's own chrome, which the pen never picks
    def redpen_rail(path: request.path, **options)
      render "redpen/notes/rail", path: path, options: options
    end

    # The pen on a document the host serves verbatim, with its own <head> and no layout.
    # Splices the rail before </body>, or appends it when the document has none. From a
    # controller: `render html: helpers.redpen_inject(document).html_safe, layout: false`.
    def redpen_inject(document, path: request.path, **options)
      rail = render("redpen/notes/standalone", path: path, options: options)
      document.match?(%r{</body>}i) ? document.sub(%r{</body>}i) { "#{rail}</body>" } : document + rail
    end
  end
end
